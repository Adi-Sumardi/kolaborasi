'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AppWindow } from 'lucide-react';
import { getToken } from '@/lib/api';

const COLORS = ['bg-teal-600', 'bg-blue-500', 'bg-amber-500', 'bg-purple-500', 'bg-rose-500', 'bg-emerald-500'];
const OTHER_COLOR = 'bg-gray-300';

const todayWib = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

function fmtDuration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m`;
  return `${sec}d`;
}

const fmtTime = (d) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });

/**
 * Ringkasan aplikasi yang dipakai karyawan per hari, dari Desktop Agent.
 * Hanya waktu aktif (bukan idle) yang dihitung.
 */
export default function AppActivityPanel({ userId }) {
  const [date, setDate] = useState(todayWib());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/monitor/app-activity?userId=${encodeURIComponent(userId)}&date=${date}`, {
          headers: { Authorization: `Bearer ${getToken()}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Gagal memuat');
        if (!cancelled) { setData(json); setError(null); }
      } catch (e) {
        if (!cancelled) setError(e.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    // Hari ini: segarkan tiap menit (agent mengirim data tiap 60 detik)
    const timer = date === todayWib() ? setInterval(load, 60000) : null;
    return () => { cancelled = true; if (timer) clearInterval(timer); };
  }, [userId, date]);

  const colorOf = useMemo(() => {
    const map = {};
    (data?.summary || []).slice(0, COLORS.length).forEach((a, i) => { map[a.app] = COLORS[i]; });
    return (app) => map[app] || OTHER_COLOR;
  }, [data]);

  const timeline = data?.timeline || [];
  const dayStart = timeline.length ? new Date(timeline[0].start).getTime() : 0;
  const dayEnd = timeline.length ? new Date(timeline[timeline.length - 1].end).getTime() : 0;
  const span = Math.max(dayEnd - dayStart, 1);
  const maxSec = data?.summary?.[0]?.seconds || 1;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <AppWindow className="w-5 h-5" />
            Aplikasi yang dipakai
          </CardTitle>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            Tanggal
            <input
              type="date"
              value={date}
              max={todayWib()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="border rounded-md px-2 py-1.5 text-sm"
            />
          </label>
        </div>
        {data && data.totalSeconds > 0 && (
          <p className="text-sm text-gray-500">
            Total waktu aktif: <span className="font-semibold text-gray-900">{fmtDuration(data.totalSeconds)}</span>
            {' · '}{fmtTime(dayStart)} – {fmtTime(dayEnd)} · waktu idle tidak dihitung
          </p>
        )}
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : loading && !data ? (
          <p className="text-sm text-gray-400">Memuat…</p>
        ) : !data || data.summary.length === 0 ? (
          <p className="text-sm text-gray-500">
            Belum ada catatan untuk tanggal ini. Catatan aplikasi membutuhkan Desktop Agent v1.6.0 atau lebih baru
            dan hanya terisi saat karyawan bekerja (tidak idle).
          </p>
        ) : (
          <>
            {/* Garis waktu: posisi = jam, warna = aplikasi */}
            <div className="relative h-6 rounded-md bg-gray-100 overflow-hidden" role="img"
                 aria-label={`Garis waktu pemakaian aplikasi ${fmtTime(dayStart)} sampai ${fmtTime(dayEnd)}`}>
              {timeline.map((s, i) => {
                const left = ((new Date(s.start).getTime() - dayStart) / span) * 100;
                const width = Math.max(((new Date(s.end) - new Date(s.start)) / span) * 100, 0.15);
                return (
                  <div
                    key={i}
                    className={`absolute top-0 h-full ${colorOf(s.app)}`}
                    style={{ left: `${left}%`, width: `${width}%` }}
                    title={`${s.app} · ${fmtTime(s.start)}–${fmtTime(s.end)}`}
                  />
                );
              })}
            </div>
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>{fmtTime(dayStart)}</span>
              <span>{fmtTime(dayEnd)}</span>
            </div>

            {/* Daftar per aplikasi, judul jendela teratas bisa dibuka */}
            <ul className="mt-4 divide-y">
              {data.summary.map((a) => (
                <li key={a.app} className="py-2">
                  <details>
                    <summary className="flex items-center gap-3 cursor-pointer list-none">
                      <span className={`w-3 h-3 rounded-sm flex-none ${colorOf(a.app)}`} />
                      <span className="flex-1 min-w-0 truncate text-sm font-medium">{a.app}</span>
                      <span className="hidden sm:block w-40 h-2 rounded-full bg-gray-100">
                        <span className={`block h-2 rounded-full ${colorOf(a.app)}`}
                              style={{ width: `${(a.seconds / maxSec) * 100}%` }} />
                      </span>
                      <span className="w-16 text-right text-sm tabular-nums">{fmtDuration(a.seconds)}</span>
                    </summary>
                    {a.titles.length > 0 ? (
                      <ul className="mt-2 ml-6 space-y-1">
                        {a.titles.map((t) => (
                          <li key={t.title} className="flex gap-3 text-xs text-gray-600">
                            <span className="flex-1 min-w-0 truncate" title={t.title}>{t.title}</span>
                            <span className="tabular-nums">{fmtDuration(t.seconds)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 ml-6 text-xs text-gray-400">Tidak ada judul jendela tercatat.</p>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </CardContent>
    </Card>
  );
}
