// Aktivitas PC: olah data app_activity (Desktop Agent) menjadi ringkasan per
// karyawan per hari, rekap tim, dan pengaturan kategori.
// Aturan kategori: lib/activity-rules.js.

import { query } from '@/lib/db';
import { normalizeActivitySettings, categorize } from '@/lib/activity-rules';

const AWAY = ['idle', 'locked', 'sleep'];
const EVENT_MIN = { fun: 5 * 60, idle: 10 * 60, locked: 60, sleep: 60 };

export async function getActivitySettings() {
  const r = await query(`SELECT value, updated_at FROM app_settings WHERE key = 'activity'`);
  return { ...normalizeActivitySettings(r.rows[0]?.value), updatedAt: r.rows[0]?.updated_at || null };
}

export async function saveActivitySettings(value, userId) {
  const v = normalizeActivitySettings(value);
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ('activity', $1, $2, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
    [JSON.stringify(v), userId]
  );
  return v;
}

/** 'YYYY-MM-DD' WIB → [awal, akhir) dalam ms */
function wibRange(date, days = 1) {
  const start = Date.parse(`${date}T00:00:00+07:00`);
  return [start, start + days * 86400000];
}

const wibToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** Rentang rekap: hari | minggu (Senin–Minggu) | bulan, berisi tanggal date */
export function periodRange(range, date) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : wibToday();
  if (range === 'week') {
    const x = new Date(`${d}T00:00:00Z`);
    const dow = (x.getUTCDay() + 6) % 7; // Senin = 0
    x.setUTCDate(x.getUTCDate() - dow);
    const from = x.toISOString().slice(0, 10);
    return { from, days: 7, ms: wibRange(from, 7) };
  }
  if (range === 'month') {
    const [y, m] = d.split('-').map(Number);
    const from = `${y}-${String(m).padStart(2, '0')}-01`;
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { from, days, ms: wibRange(from, days) };
  }
  return { from: d, days: 1, ms: wibRange(d, 1) };
}

/** Lama sesi kerja yang beririsan dengan [a, b) */
// Sesi yang tidak pernah ditutup dibatasi 16 jam, dan sesi yang tumpang
// tindih digabung, supaya jam kerja tidak terhitung dobel / > 24 jam.
const OPEN_SESSION_MAX_MS = 16 * 3600 * 1000;
function workOverlap(sessions, a, b) {
  const iv = sessions.map((s) => {
    const ci = new Date(s.clock_in).getTime();
    const co = s.clock_out ? new Date(s.clock_out).getTime() : Math.min(Date.now(), ci + OPEN_SESSION_MAX_MS);
    return [Math.max(a, ci), Math.min(b, co)];
  }).filter(([st, en]) => en > st).sort((x, y) => x[0] - y[0]);
  let sec = 0;
  let cur = null;
  for (const [st, en] of iv) {
    if (cur && st <= cur[1]) cur[1] = Math.max(cur[1], en);
    else { if (cur) sec += (cur[1] - cur[0]) / 1000; cur = [st, en]; }
  }
  if (cur) sec += (cur[1] - cur[0]) / 1000;
  return Math.round(sec);
}

function makeCategorizer(settings) {
  const cache = new Map();
  return (app, title) => {
    const k = `${app}\u0000${title}`;
    let v = cache.get(k);
    if (!v) { v = categorize(app, title, settings); cache.set(k, v); }
    return v;
  };
}

const emptyTotals = () => ({ work: 0, fun: 0, neutral: 0, idle: 0, locked: 0, sleep: 0 });

/** Detail satu karyawan satu hari (WIB) */
export async function dayActivity(userId, date) {
  const [a, b] = wibRange(date);
  const settings = await getActivitySettings();
  const cat = makeCategorizer(settings);

  const [segs, sessions, who] = await Promise.all([
    query(
      `SELECT kind, app_name, window_title, started_at, ended_at
         FROM app_activity
        WHERE user_id = $1 AND started_at >= to_timestamp($2 / 1000.0) AND started_at < to_timestamp($3 / 1000.0)
        ORDER BY started_at ASC LIMIT 20000`,
      [userId, a, b]
    ),
    query(
      `SELECT clock_in, clock_out FROM work_sessions
        WHERE user_id = $1 AND clock_in < to_timestamp($3 / 1000.0)
          AND COALESCE(clock_out, NOW()) > to_timestamp($2 / 1000.0)
          AND (clock_out IS NOT NULL OR clock_in > NOW() - INTERVAL '16 hours')
        ORDER BY clock_in`,
      [userId, a, b]
    ),
    query(`SELECT id, name, agent_version, agent_seen_at FROM users WHERE id = $1`, [userId]),
  ]);

  const totals = emptyTotals();
  const groups = new Map();
  const timeline = [];
  const funRuns = new Map(); // label → [{start,end,titles:Map}]
  const awayRuns = [];

  for (const r of segs.rows) {
    const st = new Date(r.started_at).getTime();
    const en = new Date(r.ended_at).getTime();
    const sec = Math.max(0, (en - st) / 1000);
    let c;
    if (AWAY.includes(r.kind)) {
      c = r.kind;
      const last = awayRuns[awayRuns.length - 1];
      if (last && last.kind === c && st - last.end <= 60000) last.end = Math.max(last.end, en);
      else awayRuns.push({ kind: c, start: st, end: en });
    } else {
      const info = cat(r.app_name, r.window_title);
      c = info.category;
      const key = `${info.category}|${info.label}`;
      let g = groups.get(key);
      if (!g) {
        g = { label: info.label, category: info.category, seconds: 0, apps: new Map(), titles: new Map() };
        groups.set(key, g);
      }
      g.seconds += sec;
      g.apps.set(r.app_name, (g.apps.get(r.app_name) || 0) + sec);
      const page = info.page || '';
      if (page) g.titles.set(page, (g.titles.get(page) || 0) + sec);

      if (c === 'fun') {
        const runs = funRuns.get(info.label) || [];
        const last = runs[runs.length - 1];
        if (last && st - last.end <= 120000) last.end = Math.max(last.end, en);
        else runs.push({ start: st, end: en, titles: new Map() });
        const cur = runs[runs.length - 1];
        if (page) cur.titles.set(page, (cur.titles.get(page) || 0) + sec);
        funRuns.set(info.label, runs);
      }
    }
    totals[c] += sec;

    // Linimasa: gabungkan segmen berurutan berkategori sama (jeda <= 60 dtk)
    const prev = timeline[timeline.length - 1];
    if (prev && prev.cat === c && st - prev.end <= 60000) prev.end = Math.max(prev.end, en);
    else timeline.push({ cat: c, start: st, end: en });
  }

  const topEntries = (m, n) => [...m.entries()].sort((x, y) => y[1] - x[1]).slice(0, n);
  const items = [...groups.values()].sort((x, y) => y.seconds - x.seconds).slice(0, 40).map((g) => ({
    label: g.label,
    category: g.category,
    seconds: Math.round(g.seconds),
    apps: topEntries(g.apps, 3).map(([name]) => name),
    titles: topEntries(g.titles, 8).map(([title, s]) => ({ title, seconds: Math.round(s) })),
  }));

  const events = [];
  for (const [label, runs] of funRuns) {
    for (const r of runs) {
      const sec = (r.end - r.start) / 1000;
      if (sec >= EVENT_MIN.fun) {
        events.push({ type: 'fun', label, start: r.start, end: r.end, seconds: Math.round(sec), titles: topEntries(r.titles, 3).map(([t]) => t) });
      }
    }
  }
  for (const r of awayRuns) {
    const sec = (r.end - r.start) / 1000;
    if (sec >= EVENT_MIN[r.kind]) events.push({ type: r.kind, start: r.start, end: r.end, seconds: Math.round(sec) });
  }
  events.sort((x, y) => x.start - y.start);

  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
  const u = who.rows[0] || {};
  return {
    date,
    user: { id: u.id, name: u.name, agentVersion: u.agent_version || null, agentSeenAt: u.agent_seen_at || null },
    workSeconds: workOverlap(sessions.rows, a, b),
    sessions: sessions.rows.map((s) => ({ clockIn: s.clock_in, clockOut: s.clock_out })),
    totals: round(totals),
    funLimitMin: settings.funLimitMin,
    hasAwayData: awayRuns.length > 0,
    items,
    events,
    timeline,
  };
}

/** Rekap tim untuk rentang hari / minggu / bulan */
export async function teamActivity(range, date) {
  const p = periodRange(range, date);
  const [a, b] = p.ms;
  const settings = await getActivitySettings();
  const cat = makeCategorizer(settings);

  const [people, segs, sessions] = await Promise.all([
    query(
      `SELECT id, name, role, agent_version, agent_seen_at FROM users
        WHERE role IN ('karyawan', 'sdm') AND COALESCE(is_active, true) = true ORDER BY name`
    ),
    query(
      `SELECT user_id, kind, app_name, window_title, SUM(duration_sec)::int AS sec,
              COUNT(DISTINCT (started_at AT TIME ZONE 'Asia/Jakarta')::date)::int AS days
         FROM app_activity
        WHERE started_at >= to_timestamp($1 / 1000.0) AND started_at < to_timestamp($2 / 1000.0)
        GROUP BY user_id, kind, app_name, window_title`,
      [a, b]
    ),
    query(
      `SELECT user_id, clock_in, clock_out FROM work_sessions
        WHERE clock_in < to_timestamp($2 / 1000.0) AND COALESCE(clock_out, NOW()) > to_timestamp($1 / 1000.0)
          AND (clock_out IS NOT NULL OR clock_in > to_timestamp($2 / 1000.0) - INTERVAL '16 hours')`,
      [a, b]
    ),
  ]);

  const byUser = new Map(people.rows.map((u) => [u.id, {
    id: u.id, name: u.name, role: u.role,
    agentVersion: u.agent_version || null, agentSeenAt: u.agent_seen_at || null,
    totals: emptyTotals(), fun: new Map(), workSeconds: 0, days: new Set(), firstIn: null, lastOut: null,
  }]));

  for (const r of segs.rows) {
    const u = byUser.get(r.user_id);
    if (!u) continue;
    if (AWAY.includes(r.kind)) { u.totals[r.kind] += r.sec; continue; }
    const info = cat(r.app_name, r.window_title);
    u.totals[info.category] += r.sec;
    if (info.category === 'fun') u.fun.set(info.label, (u.fun.get(info.label) || 0) + r.sec);
  }

  const sessByUser = new Map();
  for (const s of sessions.rows) {
    if (!sessByUser.has(s.user_id)) sessByUser.set(s.user_id, []);
    sessByUser.get(s.user_id).push(s);
  }
  for (const [uid, list] of sessByUser) {
    const u = byUser.get(uid);
    if (!u) continue;
    u.workSeconds = workOverlap(list, a, b);
    for (const s of list) {
      const ci = new Date(s.clock_in).getTime();
      u.days.add(new Date(ci + 7 * 3600 * 1000).toISOString().slice(0, 10));
      if (!u.firstIn || ci < u.firstIn) u.firstIn = ci;
      const co = s.clock_out ? new Date(s.clock_out).getTime() : null;
      if (co && (!u.lastOut || co > u.lastOut)) u.lastOut = co;
    }
  }

  const siteTotals = new Map();
  const rows = [...byUser.values()].map((u) => {
    for (const [label, sec] of u.fun) {
      const t = siteTotals.get(label) || { seconds: 0, people: 0 };
      t.seconds += sec; t.people += 1;
      siteTotals.set(label, t);
    }
    const daysWorked = Math.max(1, u.days.size);
    const funLimitSec = settings.funLimitMin * 60 * (p.days === 1 ? 1 : daysWorked);
    return {
      id: u.id, name: u.name, role: u.role,
      agentVersion: u.agentVersion, agentSeenAt: u.agentSeenAt,
      workSeconds: u.workSeconds,
      daysWorked: u.days.size,
      firstIn: u.firstIn, lastOut: u.lastOut,
      totals: u.totals,
      topFun: [...u.fun.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(([label, seconds]) => ({ label, seconds })),
      overFunLimit: settings.funLimitMin > 0 && u.totals.fun > funLimitSec,
    };
  });

  rows.sort((x, y) => (y.overFunLimit - x.overFunLimit) || (y.totals.fun - x.totals.fun) || x.name.localeCompare(y.name));
  const topSite = [...siteTotals.entries()].sort((x, y) => y[1].seconds - x[1].seconds)[0];

  return {
    range: range === 'week' || range === 'month' ? range : 'day',
    from: p.from,
    days: p.days,
    funLimitMin: settings.funLimitMin,
    rows,
    summary: {
      overLimit: rows.filter((r) => r.overFunLimit).map((r) => ({ name: r.name, seconds: r.totals.fun })),
      topSite: topSite ? { label: topSite[0], seconds: topSite[1].seconds, people: topSite[1].people } : null,
      awaySeconds: rows.reduce((s, r) => s + r.totals.locked + r.totals.sleep, 0),
      awayPeople: rows.filter((r) => r.totals.locked + r.totals.sleep > 0).length,
    },
  };
}
