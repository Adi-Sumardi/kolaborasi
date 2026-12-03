'use client';

// Aktivitas PC satu karyawan satu hari (desain canvas "Aktivitas PC — satu karyawan").

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { activityAPI } from '@/lib/api';
import { CATS, dur, hm, todayWib, shiftDate, longDate, agentSupportsAway, field } from './activity-common';

function Stat({ label, value, hint, tone }) {
  const border = tone === 'fun' ? 'border-[#F0C9A8]' : 'border-border';
  const color = tone === 'fun' ? 'text-[#8A3B00]' : tone === 'work' ? 'text-[#0B4F4A]' : 'text-[#4A4F57]';
  return (
    <section className={`min-w-0 flex-[1_1_200px] rounded-[14px] border ${border} bg-card px-5 py-4`}>
      <p className={`text-sm font-semibold ${color}`}>{label}</p>
      <p className="mt-1 font-display text-[30px] font-bold leading-tight">{value}</p>
      {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
    </section>
  );
}

function Timeline({ data }) {
  const { segs, from, to, ticks } = useMemo(() => {
    const segs = data.timeline || [];
    const ins = (data.sessions || []).map((s) => new Date(s.clockIn).getTime());
    const outs = (data.sessions || []).map((s) => (s.clockOut ? new Date(s.clockOut).getTime() : Date.now()));
    const starts = [...segs.map((s) => s.start), ...ins];
    const ends = [...segs.map((s) => s.end), ...outs];
    if (!starts.length) return { segs: [], from: 0, to: 0, ticks: [] };
    const H = 3600000;
    // Jam bulat di WIB (UTC+7 = kelipatan jam, jadi pembulatan jam UTC sama)
    const from = Math.floor(Math.min(...starts) / H) * H;
    const to = Math.max(from + H, Math.ceil(Math.max(...ends) / H) * H);
    const hours = (to - from) / H;
    const step = hours > 10 ? 2 : 1;
    const ticks = [];
    for (let t = from; t <= to; t += step * H) ticks.push(t);
    return { segs, from, to, ticks };
  }, [data]);

  if (!segs.length) return <p className="mt-3 text-sm text-muted-foreground">Belum ada catatan untuk hari ini.</p>;
  const span = to - from;
  return (
    <>
      <div className="relative mt-4 h-10 overflow-hidden rounded-lg bg-[#F7F6F2]" role="img"
        aria-label={`Linimasa ${hm(from)} sampai ${hm(to)}`}>
        {segs.map((s, i) => (
          <span key={i} title={`${CATS[s.cat]?.label} · ${hm(s.start)}–${hm(s.end)}`}
            className="absolute inset-y-0" style={{
              left: `${((s.start - from) / span) * 100}%`,
              width: `max(2px, ${((s.end - s.start) / span) * 100}%)`,
              background: CATS[s.cat]?.color,
            }} />
        ))}
      </div>
      <div className="relative mt-1.5 h-4 text-xs tabular-nums text-muted-foreground">
        {ticks.map((t, i) => (
          <span key={t} className={`absolute -translate-x-1/2 ${i % 2 && i !== ticks.length - 1 ? 'hidden sm:inline' : ''}`} style={{ left: `${((t - from) / span) * 100}%`, transform: i === 0 ? 'none' : i === ticks.length - 1 ? 'translateX(-100%)' : undefined }}>
            {hm(t)}
          </span>
        ))}
      </div>
    </>
  );
}

const EVENT_TEXT = {
  idle: 'Tanpa keyboard & mouse (layar menyala atau mati sendiri)',
  locked: 'Layar dikunci',
  sleep: 'PC tidur / hibernate',
};

export default function ActivityDay({ people, userId, date, onChange }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setData(null);
    setOpen(null);
    activityAPI.day(userId, date)
      .then((d) => alive && setData(d))
      .catch((e) => { if (alive) { toast.error(e.message || 'Gagal memuat aktivitas'); setData({ error: true }); } });
    return () => { alive = false; };
  }, [userId, date]);

  const t = data?.totals;
  const away = t ? t.idle + t.locked + t.sleep : 0;
  const recorded = t ? t.work + t.fun + t.neutral : 0;
  const funTop = (data?.items || []).filter((i) => i.category === 'fun').slice(0, 2);
  const isToday = date === todayWib();
  const oldAgent = data && !data.error && !agentSupportsAway(data.user?.agentVersion);

  return (
    <div>
      <form className="flex flex-wrap items-end gap-2.5" onSubmit={(e) => e.preventDefault()}>
        <label>
          <span className="sr-only">Karyawan</span>
          <select className={field} value={userId || ''} onChange={(e) => onChange({ userId: e.target.value, date })}>
            {!userId && <option value="">Pilih karyawan…</option>}
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <button type="button" className={`${field} px-3`} aria-label="Hari sebelumnya" onClick={() => onChange({ userId, date: shiftDate(date, -1) })}>‹</button>
          <label>
            <span className="sr-only">Tanggal</span>
            <input type="date" className={field} value={date} max={todayWib()} onChange={(e) => e.target.value && onChange({ userId, date: e.target.value })} />
          </label>
          <button type="button" className={`${field} px-3`} aria-label="Hari berikutnya" disabled={isToday} onClick={() => onChange({ userId, date: shiftDate(date, 1) })}>›</button>
        </div>
        <p className="pb-2.5 text-sm text-muted-foreground">{longDate(date)}</p>
      </form>

      {!userId ? (
        <p className="mt-6 text-sm text-muted-foreground">Pilih karyawan untuk melihat aktivitas PC-nya.</p>
      ) : !data ? (
        <p className="mt-6 text-sm text-muted-foreground">Memuat aktivitas…</p>
      ) : data.error ? null : (
        <>
          {oldAgent && (
            <p className="mt-4 rounded-xl border border-[#F0D3A8] bg-[#FFF8EE] px-4 py-3 text-sm text-[#7A4100]">
              {data.user?.name} memakai Desktop Agent versi lama{data.user?.agentVersion ? ` (${data.user.agentVersion})` : ''}. Aplikasi & tab tetap tercatat,
              tetapi waktu layar terkunci dan PC tidur baru tercatat setelah agent diperbarui ke v1.7.0 (otomatis lewat menu “Cek Update” di tray).
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <Stat label="Jam kerja" value={dur(data.workSeconds)}
              hint={data.sessions?.length ? `Clock-in ${hm(new Date(data.sessions[0].clockIn).getTime())}${data.sessions.at(-1).clockOut ? ` · clock-out ${hm(new Date(data.sessions.at(-1).clockOut).getTime())}` : ' · masih bekerja'}` : 'Tidak clock-in'} />
            <Stat label="Aplikasi kerja" tone="work" value={dur(t.work)} hint={data.workSeconds ? `${Math.round((t.work / data.workSeconds) * 100)}% dari jam kerja` : `${recorded ? Math.round((t.work / recorded) * 100) : 0}% dari waktu tercatat`} />
            <Stat label="Hiburan & media sosial" tone="fun" value={dur(t.fun)}
              hint={funTop.length ? funTop.map((f) => `${f.label} ${dur(f.seconds)}`).join(' · ') : 'Tidak ada'} />
            <Stat label="Tidak di depan PC" value={dur(away)} hint={`Idle ${dur(t.idle)} · terkunci ${dur(t.locked)} · tidur ${dur(t.sleep)}`} />
          </div>
          {data.funLimitMin > 0 && t.fun > data.funLimitMin * 60 && (
            <p className="mt-2 text-sm font-semibold text-[#8A3B00]">Hiburan melewati batas wajar {data.funLimitMin} menit per hari.</p>
          )}

          <section className="mt-4 rounded-[14px] border border-border bg-card px-6 py-5" aria-label="Linimasa">
            <div className="flex flex-wrap items-baseline justify-between gap-2.5">
              <h2 className="text-lg font-semibold">Linimasa</h2>
              <div className="flex flex-wrap gap-3.5 text-[13px] text-[#3A3F46]">
                {Object.entries(CATS).map(([k, c]) => (
                  <span key={k} className="inline-flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded-[3px]" style={{ background: c.color }} />{c.label}</span>
                ))}
              </div>
            </div>
            <Timeline data={data} />
          </section>

          <div className="mt-4 flex flex-wrap items-start gap-4">
            <section className="min-w-0 flex-[3_1_520px] overflow-hidden rounded-[14px] border border-border bg-card" aria-label="Aplikasi dan situs">
              <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-1.5 pt-4">
                <h2 className="text-lg font-semibold">Aplikasi &amp; situs</h2>
                <span className="text-[13px] text-muted-foreground">Tab browser dihitung dari judul tab yang sedang tampil</span>
              </div>
              {data.items.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-muted-foreground">Belum ada catatan aplikasi.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        <th className="border-b border-border px-5 py-2.5">Nama</th>
                        <th className="border-b border-border px-3 py-2.5">Kategori</th>
                        <th className="border-b border-border px-3 py-2.5 text-right">Durasi</th>
                        <th className="w-[26%] border-b border-border px-3 py-2.5">Porsi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((it, i) => {
                        const max = data.items[0].seconds || 1;
                        const isOpen = open === i;
                        return (
                          <tr key={`${it.category}-${it.label}`} className={`border-b border-[#EFEDE7] align-top last:border-0 ${it.category === 'fun' ? 'bg-[#FEF6EE]' : ''}`}>
                            <td className="px-5 py-3">
                              <b>{it.label}</b>
                              <div className="text-[13px] text-muted-foreground">
                                {it.apps.join(', ')}
                                {it.titles.length > 0 && (
                                  <> · <button type="button" className="font-semibold text-primary hover:underline" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : i)}>
                                    {isOpen ? 'sembunyikan judul' : `lihat judul (${it.titles.length})`}
                                  </button></>
                                )}
                              </div>
                              {isOpen && (
                                <ul className="mt-2 space-y-1 text-[13px]">
                                  {it.titles.map((x) => (
                                    <li key={x.title} className="flex gap-3"><span className="min-w-0 flex-1 truncate" title={x.title}>{x.title}</span><span className="tabular-nums text-muted-foreground">{dur(x.seconds)}</span></li>
                                  ))}
                                </ul>
                              )}
                            </td>
                            <td className="px-3 py-3"><span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${CATS[it.category].chip}`}>{CATS[it.category].label}</span></td>
                            <td className={`whitespace-nowrap px-3 py-3 text-right tabular-nums ${it.category === 'fun' ? 'font-semibold text-[#8A3B00]' : ''}`}>{dur(it.seconds)}</td>
                            <td className="px-3 py-3 pt-4">
                              <div className="h-2 overflow-hidden rounded bg-[#EFEDE7]"><span className="block h-full rounded" style={{ width: `${Math.max(2, (it.seconds / max) * 100)}%`, background: CATS[it.category].color }} /></div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="min-w-0 flex-[2_1_340px] rounded-[14px] border border-border bg-card px-5 py-4" aria-label="Kejadian penting">
              <h2 className="text-lg font-semibold">Kejadian penting</h2>
              <p className="mt-0.5 text-[13px] text-muted-foreground">Hiburan ≥ 5 menit, layar terkunci, PC tidur, dan idle ≥ 10 menit.</p>
              {data.events.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Tidak ada.</p>
              ) : (
                <ul className="mt-2">
                  {data.events.map((ev, i) => {
                    const c = CATS[ev.type] || CATS.fun;
                    return (
                      <li key={i} className="flex gap-3 border-t border-[#EFEDE7] py-3 text-sm first:border-t-0">
                        <span className="w-[100px] flex-none tabular-nums text-[#4A4F57]">{hm(ev.start)}–{hm(ev.end)}</span>
                        <span className="min-w-0 flex-1">
                          <span className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${c.chip}`}>
                            {ev.type === 'fun' ? ev.label : c.label} · {dur(ev.seconds)}
                          </span>
                          <span className="mt-1 block text-[#4A4F57]">
                            {ev.type === 'fun' ? (ev.titles.length ? ev.titles.map((x) => `“${x}”`).join(', ') : '') : EVENT_TEXT[ev.type]}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
