'use client';

// Rekap Aktivitas PC tim (desain canvas "Aktivitas PC — rekap tim").

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { activityAPI } from '@/lib/api';
import { CATS, dur, hm, todayWib, longDate, agentSupportsAway, field } from './activity-common';

const RANGES = [['day', 'Per hari'], ['week', 'Per minggu'], ['month', 'Per bulan']];

function periodText(d) {
  if (!d) return '';
  if (d.range === 'day') return longDate(d.from);
  const from = new Date(`${d.from}T00:00:00Z`);
  if (d.range === 'month') return from.toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const to = new Date(from); to.setUTCDate(to.getUTCDate() + 6);
  const f = (x) => x.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `${f(from)} – ${f(to)}`;
}

function Mix({ t }) {
  const parts = [['work', t.work], ['fun', t.fun], ['neutral', t.neutral], ['away', t.idle + t.locked + t.sleep]];
  const total = parts.reduce((s, [, v]) => s + v, 0);
  if (!total) return <span className="text-[13px] text-muted-foreground">Belum ada data</span>;
  const label = parts.map(([k, v]) => `${k === 'away' ? 'tidak di depan PC' : CATS[k].label.toLowerCase()} ${Math.round((v / total) * 100)}%`).join(', ');
  return (
    <div className="flex h-2.5 w-[180px] overflow-hidden rounded-full bg-[#EFEDE7]" role="img" aria-label={label} title={label}>
      {parts.map(([k, v]) => v > 0 && <span key={k} style={{ width: `${(v / total) * 100}%`, background: k === 'away' ? '#3A3F46' : CATS[k].color }} />)}
    </div>
  );
}

export default function ActivityTeam({ onOpenPerson, onOpenSettings }) {
  const [range, setRange] = useState('day');
  const [date, setDate] = useState(todayWib());
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    activityAPI.team(range, date)
      .then((d) => alive && setData(d))
      .catch((e) => { if (alive) { toast.error(e.message || 'Gagal memuat rekap'); setData({ rows: [], summary: {} }); } });
    return () => { alive = false; };
  }, [range, date]);

  const s = data?.summary || {};
  const oldAgents = (data?.rows || []).filter((r) => !agentSupportsAway(r.agentVersion));

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Rentang" className="flex overflow-hidden rounded-[10px] border border-input">
            {RANGES.map(([k, t]) => (
              <button key={k} type="button" aria-pressed={range === k} onClick={() => setRange(k)}
                className={`min-h-[44px] px-4 text-[15px] font-semibold ${range === k ? 'bg-[#1A1D21] text-white' : 'bg-white text-[#1A1D21] hover:bg-secondary'}`}>{t}</button>
            ))}
          </div>
          <label>
            <span className="sr-only">Tanggal acuan</span>
            <input type="date" className={field} value={date} max={todayWib()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </label>
          <span className="text-sm text-muted-foreground">{periodText(data)}</span>
        </div>
        <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={onOpenSettings}>Atur kategori &amp; batas →</button>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <section className="min-w-0 flex-[1_1_220px] rounded-[14px] border border-[#F0C9A8] bg-card px-5 py-4">
          <p className="text-sm font-semibold text-[#8A3B00]">Hiburan lewat batas{data ? ` (${data.funLimitMin} m/hari)` : ''}</p>
          <p className="mt-1 font-display text-[30px] font-bold leading-tight">{data ? `${s.overLimit?.length || 0} orang` : '…'}</p>
          <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{s.overLimit?.length ? s.overLimit.map((x) => `${x.name.split(' ')[0]} ${dur(x.seconds)}`).join(' · ') : 'Tidak ada'}</p>
        </section>
        <section className="min-w-0 flex-[1_1_220px] rounded-[14px] border border-border bg-card px-5 py-4">
          <p className="text-sm font-semibold text-[#4A4F57]">Situs hiburan teratas</p>
          <p className="mt-1 font-display text-[30px] font-bold leading-tight">{s.topSite?.label || '—'}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{s.topSite ? `${dur(s.topSite.seconds)} total, ${s.topSite.people} orang` : 'Tidak ada'}</p>
        </section>
        <section className="min-w-0 flex-[1_1_220px] rounded-[14px] border border-border bg-card px-5 py-4">
          <p className="text-sm font-semibold text-[#4A4F57]">PC tidur / terkunci saat jam kerja</p>
          <p className="mt-1 font-display text-[30px] font-bold leading-tight">{data ? dur(s.awaySeconds) : '…'}</p>
          <p className="mt-0.5 text-[13px] text-muted-foreground">{data ? `gabungan ${s.awayPeople || 0} orang` : ''}</p>
        </section>
      </div>

      {data && oldAgents.length > 0 && (
        <p className="mt-3 text-[13px] text-[#7A4100]">
          {oldAgents.length} karyawan masih memakai agent versi lama ({oldAgents.map((r) => r.name.split(' ')[0]).join(', ')}): layar terkunci & PC tidur mereka belum tercatat.
        </p>
      )}

      <section className="mt-4 overflow-hidden rounded-[14px] border border-border bg-card" aria-busy={!data}>
        <div className="flex flex-wrap items-baseline justify-between gap-2.5 px-5 pb-2 pt-4">
          <h2 className="text-lg font-semibold">Per karyawan</h2>
          <div className="flex flex-wrap gap-3.5 text-[13px] text-[#3A3F46]">
            {[['Kerja', CATS.work.color], ['Hiburan', CATS.fun.color], ['Netral', CATS.neutral.color], ['Tidak di depan PC', '#3A3F46']].map(([l, c]) => (
              <span key={l} className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-[3px]" style={{ background: c }} />{l}</span>
            ))}
          </div>
        </div>
        {!data ? (
          <p className="p-6 text-sm text-muted-foreground">Memuat rekap…</p>
        ) : data.rows.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">Belum ada karyawan.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="border-b border-border px-5 py-2.5">Karyawan</th>
                  <th className="border-b border-border px-3 py-2.5">{data.range === 'day' ? 'Jam kerja' : 'Hari kerja'}</th>
                  <th className="border-b border-border px-3 py-2.5">Komposisi</th>
                  <th className="border-b border-border px-3 py-2.5 text-right">Kerja</th>
                  <th className="border-b border-border px-3 py-2.5 text-right">Hiburan</th>
                  <th className="border-b border-border px-3 py-2.5">Hiburan terbanyak</th>
                  <th className="border-b border-border px-3 py-2.5 text-right">Tidak di depan PC</th>
                  <th className="border-b border-border px-3 py-2.5"><span className="sr-only">Aksi</span></th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => {
                  const away = r.totals.idle + r.totals.locked + r.totals.sleep;
                  return (
                    <tr key={r.id} className={`border-b border-[#EFEDE7] last:border-0 ${r.overFunLimit ? 'bg-[#FEF6EE]' : ''}`}>
                      <td className="whitespace-nowrap px-5 py-3">
                        <b>{r.name}</b>
                        {!agentSupportsAway(r.agentVersion) && <div className="text-xs text-muted-foreground">Agent {r.agentVersion || 'lama'}</div>}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                        {data.range === 'day'
                          ? (r.firstIn ? `${hm(r.firstIn)}–${r.lastOut && r.lastOut > r.firstIn ? hm(r.lastOut) : 'sekarang'}` : '—')
                          : `${r.daysWorked} hari · ${dur(r.workSeconds)}`}
                      </td>
                      <td className="px-3 py-3"><Mix t={r.totals} /></td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{dur(r.totals.work)}</td>
                      <td className={`whitespace-nowrap px-3 py-3 text-right tabular-nums ${r.overFunLimit ? 'font-semibold text-[#8A3B00]' : ''}`}>{dur(r.totals.fun)}</td>
                      <td className="whitespace-nowrap px-3 py-3">{r.topFun.length ? r.topFun.slice(0, 2).map((f) => `${f.label} ${dur(f.seconds)}`).join(' · ') : <span className="text-muted-foreground">—</span>}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums">{dur(away)}</td>
                      <td className="whitespace-nowrap px-3 py-3">
                        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => onOpenPerson(r.id, data.range === 'day' ? data.from : date)}>Rincian</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-[#EFEDE7] px-5 py-3.5 text-[13px] text-[#4A4F57]">
          Baris berwarna = hiburan melewati batas{data?.range !== 'day' ? ' (batas harian × hari kerja)' : ''}. Hanya jendela yang tampil di depan yang terhitung.
        </p>
      </section>
    </div>
  );
}
