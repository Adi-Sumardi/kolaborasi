'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { workSessionAPI } from '@/lib/api';
import { Skeleton } from '@/components/dashboard/parts';

const DAY = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const TARGET_MIN = 8 * 60;

const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Senin dari minggu yang memuat tanggal d (waktu lokal). */
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

const fmtH = (min) => `${Math.floor(min / 60)} j ${String(Math.round(min % 60)).padStart(2, '0')}`;
const fmtClock = (d) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const fmtRange = (a, b) => {
  const o = { day: 'numeric', month: 'short' };
  return `${new Date(a).toLocaleDateString('id-ID', o)} – ${new Date(b).toLocaleDateString('id-ID', { ...o, year: 'numeric' })}`;
};

function cellStyle(cell, isFuture, isToday) {
  if (isFuture) return 'bg-transparent text-[#B5B9BF]';
  if (!cell) return isToday ? 'bg-secondary text-muted-foreground' : 'bg-secondary text-muted-foreground';
  if (cell.working) return 'bg-[#E2F0EE] text-[#0B4F4A] ring-1 ring-[#9ED8D0]';
  if (cell.minutes >= TARGET_MIN) return 'bg-[#CFE7E2] text-[#0B4F4A]';
  if (cell.minutes >= 6 * 60) return 'bg-[#E8F3F0] text-[#0B4F4A]';
  return 'bg-[#FCE7C8] text-[#7A4100]';
}

/**
 * Kehadiran per minggu: baris = orang, kolom = Senin–Minggu.
 * Sel menampilkan total jam hari itu; arahkan kursor untuk jam masuk & jumlah sesi.
 */
export default function WeekGrid() {
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    workSessionAPI.getWeek(localKey(monday))
      .then(setData)
      .catch((e) => { toast.error(e.message || 'Gagal memuat kehadiran'); setData({ days: [], employees: [] }); });
  }, [monday]);

  const shift = (weeks) => setMonday((m) => { const x = new Date(m); x.setDate(x.getDate() + weeks * 7); return x; });
  const todayKey = localKey(new Date());
  const isThisWeek = localKey(monday) === localKey(mondayOf(new Date()));
  const sunday = new Date(monday); sunday.setDate(sunday.getDate() + 6);

  const totals = data?.employees || [];
  const workdaysSoFar = (data?.days || []).filter((d, i) => i < 5 && d <= todayKey).length;

  return (
    <section className="rounded-[14px] border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
        <div>
          <h2 className="text-lg font-semibold">Kehadiran per minggu</h2>
          <p className="text-sm text-muted-foreground">{fmtRange(monday, sunday)}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shift(-1)} aria-label="Minggu sebelumnya"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-input bg-white hover:bg-secondary">←</button>
          {!isThisWeek && (
            <button type="button" onClick={() => setMonday(mondayOf(new Date()))}
              className="min-h-[40px] rounded-[10px] border border-input bg-white px-3 text-sm font-semibold hover:bg-secondary">Minggu ini</button>
          )}
          <button type="button" onClick={() => shift(1)} disabled={isThisWeek} aria-label="Minggu berikutnya"
            className="flex h-10 w-10 items-center justify-center rounded-[10px] border border-input bg-white hover:bg-secondary disabled:opacity-40">→</button>
        </div>
      </div>

      {!data ? (
        <div className="px-5 pb-5"><Skeleton className="h-48" /></div>
      ) : totals.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-muted-foreground">Belum ada karyawan aktif.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-border text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="sticky left-0 bg-card px-5 py-2.5 text-left">Nama</th>
                {data.days.map((d, i) => (
                  <th key={d} scope="col" className={`px-2 py-2.5 text-center ${d === todayKey ? 'text-[#0B4F4A]' : ''}`}>
                    {DAY[i]} <span className="font-normal normal-case">{Number(d.slice(8))}</span>
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5 text-right">Total</th>
                <th scope="col" className="px-5 py-2.5 text-left">Sumber</th>
              </tr>
            </thead>
            <tbody>
              {totals.map((e) => {
                const short = workdaysSoFar > 0 && e.totalMinutes < workdaysSoFar * 6 * 60;
                return (
                  <tr key={e.id} className="border-b border-[#EFEDE7]">
                    <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-5 py-2.5 text-left font-semibold">
                      {e.name}{e.role === 'sdm' && <span className="ml-1 text-xs font-normal text-muted-foreground">SDM</span>}
                    </th>
                    {data.days.map((d, i) => {
                      const c = e.days[d];
                      const future = d > todayKey;
                      const weekend = i >= 5;
                      const label = future ? '' : c ? `${fmtH(c.minutes)}${c.working ? ' ·' : ''}` : weekend ? '' : 'Absen';
                      return (
                        <td key={d} className="px-1.5 py-2 text-center">
                          {label && (
                            <span
                              className={`inline-block min-w-[64px] rounded-lg px-2 py-1.5 text-[13px] font-semibold tabular-nums ${cellStyle(c, future, d === todayKey)}`}
                              title={c ? `Masuk ${fmtClock(c.firstIn)} · ${c.sessions} sesi${c.working ? ' · masih bekerja' : ''}` : 'Tidak ada sesi kerja'}
                            >
                              {d === todayKey && !c ? 'Belum' : label}
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums ${short ? 'text-[#7A4100]' : ''}`}>
                      {fmtH(e.totalMinutes)}
                    </td>
                    <td className="whitespace-nowrap px-5 py-2.5 text-muted-foreground">
                      {e.sources.length ? e.sources.map((s) => (s === 'electron' || s === 'desktop-agent' ? 'Desktop Agent' : 'Browser')).filter((v, i, a) => a.indexOf(v) === i).join(', ') : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-[#EFEDE7] px-5 py-3 text-[13px] text-[#4A4F57]">
        Hijau tua ≥ 8 jam · hijau muda ≥ 6 jam · kuning &lt; 6 jam · “·” = sesi masih berjalan. Total kuning bila di bawah rata-rata 6 jam per hari kerja.
        Arahkan kursor ke sel untuk jam masuk.
      </p>
    </section>
  );
}
