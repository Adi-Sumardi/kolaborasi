// Pencatat aplikasi aktif (foreground window) selama karyawan clock-in.
//
// Tanpa modul native: satu proses pembantu yang hidup terus (PowerShell di
// Windows, JXA/osascript di macOS) mencetak {app, title} jendela aktif tiap
// SAMPLE_SEC detik sebagai JSON per baris. Modul ini merangkai sampel menjadi
// segmen "app X dengan judul Y dari jam A sampai B", lalu mengirimnya ke server
// tiap FLUSH_SEC detik. Waktu idle tidak dicatat sebagai pemakaian aplikasi.
//
// Sejak v1.7.0 waktu "tidak di depan PC" juga dikirim sebagai segmen ber-kind:
//   idle   — tanpa keyboard/mouse >= IDLE_SEC (layar menyala atau mati sendiri)
//   locked — layar dikunci (Win+L / Ctrl+Cmd+Q)
//   sleep  — PC tidur/hibernate (event suspend, atau lompatan waktu besar)

const { spawn } = require('child_process');
const { powerMonitor } = require('electron');

const SAMPLE_SEC = 5;
const FLUSH_SEC = 60;
const IDLE_SEC = 120; // sama dengan idle-detector
const MAX_TITLE = 300;
const MAX_APP = 120;
const MAX_PENDING = 2000; // ±1,5 hari segmen bila server tak terjangkau
const BATCH = 200;

const WIN_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class KkpFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
}
"@
$cache = @{}
while ($true) {
  $h = [KkpFg]::GetForegroundWindow()
  $sb = New-Object System.Text.StringBuilder 512
  [void][KkpFg]::GetWindowText($h, $sb, 512)
  [uint32]$procId = 0
  [void][KkpFg]::GetWindowThreadProcessId($h, [ref]$procId)
  $name = ''
  if ($procId -ne 0) {
    if ($cache.ContainsKey($procId)) { $name = $cache[$procId] } else {
      $p = Get-Process -Id $procId
      if ($p) {
        $name = $p.ProcessName
        try { $d = $p.MainModule.FileVersionInfo.FileDescription; if ($d) { $name = $d } } catch {}
        if ($cache.Count -gt 500) { $cache.Clear() }
        $cache[$procId] = $name
      }
    }
  }
  [Console]::Out.WriteLine((@{ app = $name; title = $sb.ToString() } | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  Start-Sleep -Seconds ${SAMPLE_SEC}
}
`;

// Judul jendela di macOS dibaca lewat CGWindowList — butuh izin Screen
// Recording yang memang sudah diminta agent. Tanpa izin, judul kosong tapi
// nama aplikasi tetap tercatat.
const MAC_SCRIPT = `
ObjC.import('AppKit');
ObjC.import('CoreGraphics');
function titleFor(pid) {
  try {
    var arr = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0)));
    for (var i = 0; i < arr.length; i++) {
      var w = arr[i];
      if (w.kCGWindowOwnerPID === pid && w.kCGWindowLayer === 0) return w.kCGWindowName || '';
    }
  } catch (e) {}
  return '';
}
var out = $.NSFileHandle.fileHandleWithStandardOutput;
while (true) {
  var name = '', title = '';
  try {
    var a = $.NSWorkspace.sharedWorkspace.frontmostApplication;
    if (!a.isNil()) { name = ObjC.unwrap(a.localizedName) || ''; title = titleFor(a.processIdentifier); }
  } catch (e) {}
  out.writeData($(JSON.stringify({ app: name, title: title }) + '\\n').dataUsingEncoding($.NSUTF8StringEncoding));
  delay(${SAMPLE_SEC});
}
`;

let running = false;
let child = null;
let restartTimer = null;
let restartDelay = 2000;
let flushTimer = null;
let sendFn = null;
let onChangeFn = null;
let current = null; // { app, title, start, last }
let away = null; // { kind: 'idle'|'locked'|'sleep', start }
let lastSampleAt = 0;
const AWAY_CHUNK_MS = 3600 * 1000; // server menolak segmen > 1 jam
let pending = [];
let inFlight = false;

function spawnHelper() {
  if (process.platform === 'win32') {
    const encoded = Buffer.from(WIN_SCRIPT, 'utf16le').toString('base64');
    return spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true });
  }
  if (process.platform === 'darwin') {
    const p = spawn('osascript', ['-l', 'JavaScript']);
    p.stdin.end(MAC_SCRIPT);
    return p;
  }
  return null; // Linux: belum didukung
}

function startHelper() {
  if (!running) return;
  child = spawnHelper();
  if (!child) {
    console.log('[AppTracker] Platform tidak didukung:', process.platform);
    return;
  }

  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    restartDelay = 2000; // helper sehat — reset backoff
    buf += chunk;
    let nl;
    while ((nl = buf.indexOf('\n')) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      try { handleSample(JSON.parse(line)); } catch { /* baris rusak, abaikan */ }
    }
  });
  child.stderr.on('data', (d) => console.log('[AppTracker] helper:', String(d).trim().slice(0, 300)));
  child.on('exit', (code) => {
    child = null;
    if (!running) return;
    console.log(`[AppTracker] Helper berhenti (code ${code}), restart dalam ${restartDelay / 1000}s`);
    restartTimer = setTimeout(startHelper, restartDelay);
    restartDelay = Math.min(restartDelay * 2, 60000);
  });
}

function clean(s, max) {
  return String(s || '').replace(/\.exe$/i, '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

function closeCurrent(endMs) {
  if (!current) return;
  const end = Math.max(current.start, endMs);
  if (end - current.start >= 1000) {
    pending.push({
      app: current.app,
      title: current.title,
      startedAt: new Date(current.start).toISOString(),
      endedAt: new Date(end).toISOString()
    });
    if (pending.length > MAX_PENDING) pending.splice(0, pending.length - MAX_PENDING);
  }
  current = null;
}

function pushPending(seg) {
  pending.push(seg);
  if (pending.length > MAX_PENDING) pending.splice(0, pending.length - MAX_PENDING);
}

function startAway(kind, startMs) {
  if (away) {
    if (away.kind === kind) return;
    endAway(startMs);
  }
  closeCurrent(startMs);
  away = { kind, start: startMs };
  console.log(`[AppTracker] Mulai ${kind}`);
}

function endAway(endMs) {
  if (!away) return;
  const end = Math.max(away.start, endMs);
  // Dipecah per jam supaya lolos validasi server (maks 1 jam per segmen)
  for (let t = away.start; end - t >= 1000; t += AWAY_CHUNK_MS) {
    const e = Math.min(end, t + AWAY_CHUNK_MS);
    pushPending({
      kind: away.kind,
      app: '',
      title: '',
      startedAt: new Date(t).toISOString(),
      endedAt: new Date(e).toISOString()
    });
  }
  console.log(`[AppTracker] Selesai ${away.kind} (${Math.round((end - away.start) / 1000)} dtk)`);
  away = null;
}

const onLock = () => startAway('locked', Date.now());
// Setelah unlock/resume, jeda tanpa sampel sudah tercatat lewat event —
// reset lastSampleAt supaya deteksi lompatan waktu tidak mencatatnya dua kali.
const onUnlock = () => { lastSampleAt = Date.now(); if (away?.kind === 'locked') endAway(Date.now()); };
const onSuspend = () => startAway('sleep', Date.now());
const onResume = () => { lastSampleAt = Date.now(); if (away?.kind === 'sleep') endAway(Date.now()); };

function handleSample(sample) {
  const now = Date.now();
  const idleSec = powerMonitor.getSystemIdleTime();

  // Lompatan waktu besar = PC tidur/hibernate: tutup segmen di sampel terakhir
  if (current && now - current.last > SAMPLE_SEC * 4000) {
    closeCurrent(current.last + SAMPLE_SEC * 1000);
  }
  // Event suspend terlewat (mis. tutup laptop mendadak): jeda > 3 menit tanpa
  // sampel dicatat sebagai tidur
  if (lastSampleAt && now - lastSampleAt > 180000 && !(away && away.kind !== 'idle')) {
    const from = lastSampleAt + SAMPLE_SEC * 1000;
    startAway('sleep', from);
    endAway(now);
  }
  lastSampleAt = now;

  if (away && (away.kind === 'locked' || away.kind === 'sleep')) {
    // Sampel yang datang > 1 menit setelah suspend berarti PC sudah bangun
    // (jaga-jaga bila event resume tidak terkirim)
    if (away.kind === 'sleep' && now - away.start > 60000) endAway(now);
    else return;
  }

  if (idleSec >= IDLE_SEC) {
    if (!away) startAway('idle', now - idleSec * 1000);
    return;
  }
  if (away?.kind === 'idle') endAway(now - idleSec * 1000);

  const app = clean(sample.app, MAX_APP) || 'Tidak diketahui';
  const title = clean(sample.title, MAX_TITLE);

  if (current && current.app === app && current.title === title) {
    current.last = now;
    return;
  }

  closeCurrent(now);
  current = { app, title, start: now, last: now };
  if (onChangeFn) onChangeFn({ app, title });
}

function flush() {
  // Potong segmen berjalan supaya data tidak tertahan lama di satu jendela
  if (current) {
    const now = Date.now();
    const { app, title } = current;
    closeCurrent(now);
    current = { app, title, start: now, last: now };
  }
  if (inFlight || pending.length === 0 || !sendFn) return;

  const batch = pending.slice(0, BATCH);
  inFlight = true;
  const sent = sendFn(batch, (ok) => {
    inFlight = false;
    if (ok) pending.splice(0, batch.length);
  });
  if (!sent) inFlight = false; // offline — coba lagi di flush berikutnya
}

/**
 * @param {(batch: object[], ack: (ok: boolean) => void) => boolean} send
 *        Mengirim batch; return false bila tidak tersambung.
 * @param {(cur: {app: string, title: string}) => void} [onChange]
 */
function start(send, onChange) {
  if (running) return;
  running = true;
  sendFn = send;
  onChangeFn = onChange || null;
  away = null;
  lastSampleAt = 0;
  powerMonitor.on('lock-screen', onLock);
  powerMonitor.on('unlock-screen', onUnlock);
  powerMonitor.on('suspend', onSuspend);
  powerMonitor.on('resume', onResume);
  startHelper();
  flushTimer = setInterval(flush, FLUSH_SEC * 1000);
  console.log('[AppTracker] Mulai mencatat aplikasi aktif');
}

function stop() {
  if (!running) return;
  running = false;
  if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
  if (flushTimer) { clearInterval(flushTimer); flushTimer = null; }
  powerMonitor.removeListener('lock-screen', onLock);
  powerMonitor.removeListener('unlock-screen', onUnlock);
  powerMonitor.removeListener('suspend', onSuspend);
  powerMonitor.removeListener('resume', onResume);
  endAway(Date.now());
  closeCurrent(Date.now());
  flush(); // usaha terakhir mengirim sisa data
  if (child) { child.kill(); child = null; }
  console.log('[AppTracker] Berhenti');
}

function isRunning() {
  return running;
}

module.exports = { start, stop, flush, isRunning };
