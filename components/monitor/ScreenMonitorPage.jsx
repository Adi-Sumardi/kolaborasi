'use client';

// Monitor layar (desain canvas "Monitor Layar"). Dua tampilan:
//  - Semua (hemat data): pratinjau semua karyawan, 0,2 fps resolusi kecil
//  - Satu layar (jernih): satu karyawan, 2 fps 1600px, plus catatan aplikasi
// Logika koneksi (Desktop Agent via Socket.IO, cadangan WebRTC browser share)
// sama dengan versi sebelumnya; yang berubah tata letak & alurnya.

import { useState, useEffect, useRef, useMemo } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getToken } from '@/lib/api';
import { initSocket } from '@/lib/socket-client';
import AppActivityPanel from '@/components/AppActivityPanel';

const GRID_FPS = 0.2;

function since(d) {
  if (!d) return null;
  const diff = Date.now() - new Date(d).getTime();
  if (!(diff >= 0)) return null;
  const m = Math.floor(diff / 60000);
  if (m < 60) return `${m} m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} j ${m % 60} m`;
  return `${Math.floor(h / 24)} hari`;
}

function lastSeenText(d) {
  if (!d) return 'Offline';
  const t = new Date(d);
  const today = new Date();
  const yest = new Date(); yest.setDate(today.getDate() - 1);
  const hm = t.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  if (t.toDateString() === today.toDateString()) return `Offline sejak ${hm}`;
  if (t.toDateString() === yest.toDateString()) return `Offline sejak kemarin ${hm}`;
  return `Offline sejak ${t.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}`;
}

/** Ringkasan keadaan satu karyawan untuk daftar & grid */
function stateOf(act) {
  const status = act?.status === 'online' || act?.status === 'idle' ? act.status : 'offline';
  const app = act?.currentApp ? `${act.currentApp}${act.currentTitle ? ` — ${act.currentTitle}` : ''}` : (act?.pageLabel ? `Kolaborasi — ${act.pageLabel}` : null);
  let sub;
  if (status === 'offline') sub = lastSeenText(act?.lastActivity);
  else {
    const via = act?.agentConnected ? 'Desktop Agent' : act?.screenReady ? 'Browser share' : 'Tanpa agent';
    sub = status === 'idle' ? `Idle · ${via}` : `Online · ${via}`;
  }
  const dot = status === 'online' ? 'bg-[#12805C]' : status === 'idle' ? 'bg-[#B7791F]' : 'bg-[#9AA0A8]';
  return { status, app, sub, dot, agent: !!act?.agentConnected, browser: !act?.agentConnected && !!act?.screenReady };
}

export default function ScreenMonitorPage() {
  const [allEmployees, setAllEmployees] = useState(null);
  const [activities, setActivities] = useState({});
  const [view, setView] = useState('all'); // 'all' | 'one'
  const [selectedId, setSelectedId] = useState(null);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [monitorSource, setMonitorSource] = useState(null); // 'agent' | 'webrtc'
  const [connectedAt, setConnectedAt] = useState(null);
  const [thumbs, setThumbs] = useState({});
  const [, setTick] = useState(0);

  const videoRef = useRef(null);
  const imgRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const socketRef = useRef(null);
  const screenBoxRef = useRef(null);
  const activeSessionIdRef = useRef(null);
  const watchedUserIdRef = useRef(null);
  const agentFrameHandlerRef = useRef(null);

  const getActivity = (id) => activities[id] || null;
  const selected = (allEmployees || []).find((e) => e.id === selectedId) || null;

  // ---------- Socket & data ----------
  useEffect(() => {
    const socket = initSocket();
    socketRef.current = socket;

    const joinMonitor = () => {
      socket.emit('activity:join-monitor');
      socket.emit('activity:request-all');
    };
    const onActivityUpdate = (data) => {
      setActivities((prev) => ({
        ...prev,
        [data.userId]: {
          status: data.status,
          page: data.page,
          pageLabel: data.pageLabel,
          onlineSince: data.onlineSince,
          lastActivity: data.lastActivity,
          screenReady: data.screenReady || false,
          agentConnected: data.agentConnected || false,
          workStartedAt: data.workStartedAt || null,
          currentApp: data.currentApp || null,
          currentTitle: data.currentTitle || null,
        },
      }));
    };
    const onAllData = (all) => setActivities(all || {});

    if (socket) {
      if (socket.connected) joinMonitor();
      socket.on('connect', joinMonitor);
      socket.on('activity:update', onActivityUpdate);
      socket.on('activity:all-data', onAllData);
      socket.on('monitor:answer', handleAnswer);
      socket.on('monitor:ice-candidate', handleIceCandidate);
    }

    (async () => {
      try {
        const res = await fetch('/api/users', { headers: { Authorization: `Bearer ${getToken()}` } });
        const data = res.ok ? await res.json() : { users: [] };
        setAllEmployees((data.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role) && u.monitorCode));
      } catch {
        setAllEmployees([]);
      }
    })();

    const interval = setInterval(() => setTick((t) => t + 1), 30000);
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);

    return () => {
      clearInterval(interval);
      document.removeEventListener('fullscreenchange', onFs);
      if (socket) {
        socket.off('connect', joinMonitor);
        socket.off('activity:update', onActivityUpdate);
        socket.off('activity:all-data', onAllData);
        socket.off('monitor:answer', handleAnswer);
        socket.off('monitor:ice-candidate', handleIceCandidate);
        // Tanpa unwatch, agent karyawan terus mengambil gambar walau admin sudah pindah halaman
        if (agentFrameHandlerRef.current) {
          socket.off('agent:frame', agentFrameHandlerRef.current);
          agentFrameHandlerRef.current = null;
        }
        if (watchedUserIdRef.current) {
          socket.emit('agent:unwatch', { targetUserId: watchedUserIdRef.current });
          watchedUserIdRef.current = null;
        }
        if (activeSessionIdRef.current) {
          socket.emit('monitor:stop', { sessionId: activeSessionIdRef.current });
          activeSessionIdRef.current = null;
        }
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
        peerConnectionRef.current = null;
      }
      if (imgRef.current?.src?.startsWith('blob:')) URL.revokeObjectURL(imgRef.current.src);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Karyawan dengan desktop agent aktif (string agar effect tidak re-run tiap update kecil)
  const agentIds = useMemo(
    () => (allEmployees || []).filter((e) => activities[e.id]?.agentConnected).map((e) => e.id).sort().join(','),
    [allEmployees, activities]
  );

  // ---------- Grid pratinjau (hanya di tampilan "Semua") ----------
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || view !== 'all' || isScreenSharing) return;
    const targets = agentIds ? agentIds.split(',') : [];
    if (targets.length === 0) return;

    const onFrame = (data) => {
      const url = URL.createObjectURL(new Blob([data.frame], { type: 'image/jpeg' }));
      setThumbs((prev) => {
        if (prev[data.userId]) URL.revokeObjectURL(prev[data.userId]);
        return { ...prev, [data.userId]: url };
      });
    };
    socket.on('agent:frame', onFrame);
    targets.forEach((id) => socket.emit('agent:watch', { targetUserId: id, fps: GRID_FPS, width: 480, quality: 55 }));

    return () => {
      socket.off('agent:frame', onFrame);
      // Jangan unwatch karyawan yang baru saja mulai ditonton penuh (watch fps:2
      // terkirim lebih dulu; unwatch di sini akan mematikannya)
      targets.forEach((id) => {
        if (id === watchedUserIdRef.current) return;
        socket.emit('agent:unwatch', { targetUserId: id });
      });
      setThumbs((prev) => {
        Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
        return {};
      });
    };
  }, [agentIds, view, isScreenSharing]);

  // ---------- Satu layar ----------
  const startView = async (employee) => {
    const act = getActivity(employee.id);
    if (act?.agentConnected) return startAgentView(employee);

    setConnecting(true);
    try {
      const res = await fetch('/api/monitor/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ monitorCode: employee.monitorCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Gagal terhubung');
        return;
      }
      activeSessionIdRef.current = data.session.id;
      await startWebRTC(employee.id, data.session.id);
      setIsScreenSharing(true);
      setMonitorSource('webrtc');
      setConnectedAt(new Date());
      toast.success(`Meminta layar ${employee.name}…`);
    } catch {
      toast.error('Gagal terhubung ke karyawan');
    } finally {
      setConnecting(false);
    }
  };

  const startAgentView = (employee) => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit('agent:watch', { targetUserId: employee.id, fps: 2, width: 1600, quality: 75 });
    const frameHandler = (data) => {
      if (data.userId !== employee.id) return;
      const url = URL.createObjectURL(new Blob([data.frame], { type: 'image/jpeg' }));
      if (imgRef.current) {
        const old = imgRef.current.src;
        imgRef.current.src = url;
        if (old?.startsWith('blob:')) URL.revokeObjectURL(old);
      } else {
        URL.revokeObjectURL(url);
      }
    };
    socket.on('agent:frame', frameHandler);
    agentFrameHandlerRef.current = frameHandler;
    watchedUserIdRef.current = employee.id;
    setIsScreenSharing(true);
    setMonitorSource('agent');
    setConnectedAt(new Date());
  };

  const startWebRTC = async (targetUserId, sessionId) => {
    if (peerConnectionRef.current) peerConnectionRef.current.close();
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }],
    });
    peerConnectionRef.current = pc;
    pc.ontrack = (event) => {
      if (videoRef.current) videoRef.current.srcObject = event.streams[0];
    };
    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.emit('monitor:ice-candidate', { candidate: event.candidate, targetUserId, sessionId });
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (pc !== peerConnectionRef.current) return;
      if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed') {
        toast.error('Koneksi layar terputus');
        stopView(); // tutup juga sesinya di DB
      }
    };
    pc.addTransceiver('video', { direction: 'recvonly' });
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socketRef.current?.emit('monitor:offer', { offer, targetUserId, sessionId });
  };

  async function handleAnswer(data) {
    if (data.sessionId && data.sessionId !== activeSessionIdRef.current) return;
    const pc = peerConnectionRef.current;
    if (pc && pc.signalingState === 'have-local-offer') {
      try { await pc.setRemoteDescription(new RTCSessionDescription(data.answer)); } catch (err) { console.error(err); }
    }
  }

  async function handleIceCandidate(data) {
    if (data.sessionId && data.sessionId !== activeSessionIdRef.current) return;
    const pc = peerConnectionRef.current;
    if (pc && pc.signalingState !== 'closed') {
      try { await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); } catch (err) { console.error(err); }
    }
  }

  function stopView() {
    const socket = socketRef.current;
    if (socket) {
      if (watchedUserIdRef.current) {
        socket.emit('agent:unwatch', { targetUserId: watchedUserIdRef.current });
        watchedUserIdRef.current = null;
      }
      if (agentFrameHandlerRef.current) {
        socket.off('agent:frame', agentFrameHandlerRef.current);
        agentFrameHandlerRef.current = null;
      }
    }
    if (imgRef.current?.src?.startsWith('blob:')) {
      URL.revokeObjectURL(imgRef.current.src);
      imgRef.current.removeAttribute('src');
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (activeSessionIdRef.current) {
      const sessionId = activeSessionIdRef.current;
      if (socket?.connected) socket.emit('monitor:stop', { sessionId });
      fetch('/api/monitor/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ sessionId }),
      }).catch(() => {});
      activeSessionIdRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    setIsScreenSharing(false);
    setMonitorSource(null);
    setConnectedAt(null);
  }

  /** Pilih karyawan → tampilan satu layar. Agent langsung tersambung;
   *  browser share menunggu tombol karena karyawan akan dimintai izin. */
  const openOne = (emp) => {
    if (isScreenSharing) stopView();
    setSelectedId(emp.id);
    setView('one');
    const act = getActivity(emp.id);
    if (act?.agentConnected && act.status !== 'offline') startAgentView(emp);
  };

  const switchView = (v) => {
    if (v === view) return;
    if (v === 'all' && isScreenSharing) stopView();
    setView(v);
  };

  const toggleFullscreen = () => {
    if (!screenBoxRef.current) return;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else screenBoxRef.current.requestFullscreen?.();
  };

  const copyDownloadLink = async () => {
    const link = `${window.location.origin}/`;
    try {
      await navigator.clipboard.writeText(link);
      toast.success('Link halaman unduhan Desktop Agent disalin');
    } catch {
      toast.message(`Unduh Desktop Agent di ${link}`);
    }
  };

  // ---------- Turunan ----------
  const order = { online: 0, idle: 1, offline: 2 };
  const sorted = useMemo(() => [...(allEmployees || [])].sort((a, b) => {
    const sa = stateOf(activities[a.id]).status;
    const sb = stateOf(activities[b.id]).status;
    return (order[sa] ?? 2) - (order[sb] ?? 2) || a.name.localeCompare(b.name);
  }), [allEmployees, activities]); // eslint-disable-line react-hooks/exhaustive-deps

  const counts = sorted.reduce((c, e) => {
    const s = stateOf(activities[e.id]);
    c[s.status] += 1;
    if (s.agent) c.agent += 1;
    return c;
  }, { online: 0, idle: 0, offline: 0, agent: 0 });

  const selState = selected ? stateOf(getActivity(selected.id)) : null;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="max-w-2xl text-[15px] text-[#4A4F57]">
            Hanya Owner &amp; Super Admin. Setiap sesi pemantauan tercatat.
          </p>
          {allEmployees && (
            <p className="mt-1 text-sm text-muted-foreground">
              {counts.online} online · {counts.idle} idle · {counts.offline} offline · {counts.agent} Desktop Agent aktif
            </p>
          )}
        </div>
        <div role="group" aria-label="Tampilan" className="flex overflow-hidden rounded-[10px] border border-input">
          {[['all', 'Semua (hemat data)'], ['one', 'Satu layar (jernih)']].map(([v, t]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => switchView(v)}
              className={`min-h-[44px] px-4 text-[15px] font-semibold ${view === v ? 'bg-[#1A1D21] text-white' : 'bg-white text-[#1A1D21] hover:bg-secondary'}`}>{t}</button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-start gap-5">
        {/* Daftar karyawan */}
        <section className="min-w-0 flex-[1_1_260px] rounded-[14px] border border-border bg-card p-2.5 lg:sticky lg:top-20" aria-label="Karyawan">
          {!allEmployees ? (
            <p className="p-4 text-sm text-muted-foreground">Memuat karyawan…</p>
          ) : sorted.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Belum ada karyawan dengan kode monitor.</p>
          ) : (
            <ul className="max-h-[70vh] overflow-y-auto">
              {sorted.map((emp) => {
                const s = stateOf(activities[emp.id]);
                const on = view === 'one' && selectedId === emp.id;
                return (
                  <li key={emp.id}>
                    <button type="button" onClick={() => openOne(emp)} aria-current={on ? 'true' : undefined}
                      className={`flex min-h-[56px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-sm ${on ? 'bg-[#F1F8F6]' : 'hover:bg-[#FBFAF7]'}`}>
                      <span className={`h-2.5 w-2.5 flex-none rounded-full ${s.dot}`} aria-hidden />
                      <span className={`min-w-0 flex-1 ${s.status === 'offline' ? 'text-muted-foreground' : ''}`}>
                        <b className="block truncate text-foreground">{emp.name}</b>
                        <span className="block truncate text-[13px] text-muted-foreground">{s.sub}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="min-w-0 flex-[3_1_560px]">
          {view === 'all' ? (
            <section aria-label="Layar semua karyawan" className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3.5">
              {sorted.map((emp) => {
                const s = stateOf(activities[emp.id]);
                return (
                  <figure key={emp.id} className="m-0">
                    {s.status === 'offline' ? (
                      <div className="flex aspect-[16/10] flex-col items-center justify-center gap-1 rounded-[10px] bg-[#EFEDE7] text-sm text-muted-foreground">
                        Offline
                        {activities[emp.id]?.lastActivity && (
                          <span className="text-xs">{lastSeenText(activities[emp.id].lastActivity).replace('Offline ', '')}</span>
                        )}
                      </div>
                    ) : (
                      <button type="button" onClick={() => openOne(emp)} aria-label={`Buka layar ${emp.name}`}
                        className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-[10px] bg-[#1E2328] text-[13px] text-[#C9CED4] ring-primary transition hover:ring-2">
                        {s.agent && thumbs[emp.id] ? (
                          <img src={thumbs[emp.id]} alt="" className="h-full w-full object-contain" />
                        ) : s.agent ? (
                          'Menunggu gambar…'
                        ) : s.browser ? (
                          'Browser share · klik untuk meminta layar'
                        ) : (
                          'Desktop Agent tidak aktif'
                        )}
                        {s.agent && s.status === 'online' && <span className="absolute left-2 top-2 rounded-full bg-[#B42318] px-2 py-0.5 text-[11px] font-bold text-white">LIVE</span>}
                        {s.status === 'idle' && <span className="absolute left-2 top-2 rounded-full bg-[#B7791F] px-2 py-0.5 text-[11px] font-bold text-white">IDLE</span>}
                      </button>
                    )}
                    <figcaption className="mt-1.5 truncate text-[13px]">
                      <b>{emp.name}</b>
                      {s.status !== 'offline' && s.app && <span className="text-muted-foreground"> · {s.app}</span>}
                      {s.status !== 'offline' && !s.agent && (
                        <> · <button type="button" className="font-semibold text-primary hover:underline" onClick={copyDownloadLink}>salin link unduhan agent</button></>
                      )}
                    </figcaption>
                  </figure>
                );
              })}
              {allEmployees && sorted.length > 0 && counts.agent > 0 && (
                <p className="col-span-full text-xs text-muted-foreground">Pratinjau diperbarui tiap 5 detik untuk menghemat data. Klik layar untuk tampilan jernih.</p>
              )}
            </section>
          ) : !selected ? (
            <section className="rounded-[14px] border border-border bg-card p-10 text-center">
              <p className="font-semibold">Pilih karyawan di daftar</p>
              <p className="mt-1 text-sm text-muted-foreground">Layar Desktop Agent langsung tersambung; browser share meminta izin karyawan lebih dulu.</p>
            </section>
          ) : (
            <div className="space-y-5">
              <section className="rounded-[14px] border border-border bg-card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 text-lg font-semibold">
                      <span className={`h-2.5 w-2.5 rounded-full ${selState.dot}`} aria-hidden />{selected.name}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {selState.sub}
                      {selState.status !== 'offline' && since(getActivity(selected.id)?.onlineSince) && ` · online ${since(getActivity(selected.id)?.onlineSince)}`}
                    </p>
                    {selState.status !== 'offline' && selState.app && <p className="mt-1 truncate text-sm"><b>Sedang membuka:</b> {selState.app}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {isScreenSharing ? (
                      <>
                        <Button variant="outline" onClick={toggleFullscreen}>{isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}</Button>
                        <Button variant="outline" onClick={stopView}>Tutup layar</Button>
                      </>
                    ) : (
                      <Button onClick={() => startView(selected)} disabled={connecting || selState.status === 'offline'}>
                        {connecting ? 'Menghubungkan…' : selState.agent ? 'Lihat layar' : 'Minta layar (browser)'}
                      </Button>
                    )}
                  </div>
                </div>

                <div ref={screenBoxRef} className="mt-4 flex aspect-video items-center justify-center overflow-hidden rounded-[10px] bg-[#1E2328] text-sm text-[#C9CED4]">
                  {isScreenSharing && monitorSource === 'agent' ? (
                    <img ref={imgRef} className="h-full w-full object-contain" alt={`Layar ${selected.name}`} />
                  ) : isScreenSharing ? (
                    <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-contain" />
                  ) : selState.status === 'offline' ? (
                    'Karyawan sedang offline'
                  ) : selState.agent ? (
                    'Tekan “Lihat layar” untuk menyambung'
                  ) : selState.browser ? (
                    'Browser share siap · karyawan langsung tersambung'
                  ) : (
                    <span className="px-6 text-center">Desktop Agent tidak aktif. Karyawan akan dimintai izin oleh browser.{' '}
                      <button type="button" className="font-semibold text-white underline" onClick={copyDownloadLink}>Salin link unduhan agent</button>
                    </span>
                  )}
                </div>
                {isScreenSharing && (
                  <p className="mt-2 text-xs text-muted-foreground">
                    {monitorSource === 'agent' ? 'Desktop Agent · semua monitor' : 'Browser share'} · tersambung sejak {connectedAt?.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · sesi ini tercatat
                  </p>
                )}
              </section>

              <AppActivityPanel userId={selected.id} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
