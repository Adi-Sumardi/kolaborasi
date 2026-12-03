'use client';

// Surat DJP (desain canvas "Surat DJP"): SP2DK + Surat Teguran dalam satu
// halaman. Tabel di kiri, panel tindakan untuk surat terpilih di kanan.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import PageTabs from '@/components/PageTabs';
import { Chip, fmtDay, relDays, deadlineTone } from '@/components/dashboard/parts';
import { sp2dkAPI, warningLetterAPI, clientAPI } from '@/lib/api';
import LetterForm from './LetterForm';
import { useClientJobs, jobOptionLabel, todayKey, daysBetween, rupiah } from './common';

const field = 'w-full min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const label = 'mb-1.5 block text-sm font-semibold';
const th = 'border-b border-border px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const td = 'px-3 py-3 align-top';

/** Penyebab SP2DK sebagai chip */
function causeOf(n) {
  if (n.errorType === 'kkp_sampling') return { tone: 'muted', text: 'Bukan kesalahan staf' };
  if (n.errorType === 'employee_error' || n.errorType === 'custom') {
    return n.penaltyPoints > 0 ? { tone: 'danger', text: `Kesalahan staf · −${n.penaltyPoints}` } : { tone: 'muted', text: 'Kesalahan staf · tanpa potongan' };
  }
  return { tone: 'warn', text: 'Perlu dikonfirmasi' };
}

export default function SuratDJPPage({ user, sub, onSubChange }) {
  const tab = sub === 'teguran' ? 'teguran' : 'sp2dk';
  const [notices, setNotices] = useState(null);
  const [letters, setLetters] = useState(null);
  const [clients, setClients] = useState([]);
  const [year, setYear] = useState('all');
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ open: false, letter: null, kind: 'sp2dk' });
  const canDelete = ['super_admin', 'owner'].includes(user?.role);
  const today = todayKey();

  const load = useCallback(async () => {
    try {
      const [s, w] = await Promise.all([sp2dkAPI.getAll(), warningLetterAPI.getAll()]);
      setNotices(s.sp2dkNotices || []);
      setLetters(w.warningLetters || []);
    } catch (e) {
      toast.error(e.message || 'Gagal memuat surat');
      setNotices((v) => v || []);
      setLetters((v) => v || []);
    }
  }, []);

  useEffect(() => {
    load();
    clientAPI.getAll({ all: true }).then((r) => setClients((r.clients || []).sort((a, b) => a.name.localeCompare(b.name)))).catch(() => {});
  }, [load]);

  const years = useMemo(() => {
    const ys = new Set([new Date().getFullYear()]);
    [...(notices || []), ...(letters || [])].forEach((x) => x.letterDate && ys.add(Number(x.letterDate.slice(0, 4))));
    return [...ys].sort((a, b) => b - a);
  }, [notices, letters]);

  const inYear = (x) => year === 'all' || x.letterDate?.startsWith(year);

  const sp2dkRows = useMemo(() => (notices || []).filter(inYear).map((n) => {
    const open = n.status !== 'responded';
    const left = open && n.deadline ? daysBetween(today, n.deadline) : null;
    return { ...n, open, left };
  }).sort((a, b) => (b.open - a.open) || (a.open ? (a.deadline || '').localeCompare(b.deadline || '') : (b.letterDate || '').localeCompare(a.letterDate || ''))),
  [notices, year, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const teguranRows = useMemo(() => (letters || []).filter(inYear)
    .sort((a, b) => (b.letterDate || '').localeCompare(a.letterDate || '')), [letters, year]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSp2dk = (notices || []).filter((n) => n.status !== 'responded').length;
  const tabs = [
    { id: 'sp2dk', label: `SP2DK${notices ? ` · ${activeSp2dk} aktif` : ''}` },
    { id: 'teguran', label: `Surat Teguran${letters ? ` · ${teguranRows.length}` : ''}` },
  ];

  // Pilihan bawaan: surat pertama yang butuh tindakan
  const rows = tab === 'sp2dk' ? sp2dkRows : teguranRows;
  const current = rows.find((r) => r.id === selected)
    || (tab === 'sp2dk' ? sp2dkRows.find((r) => r.errorType === 'unconfirmed' || r.open) : null)
    || rows[0] || null;

  const openForm = (letter = null) => setForm({ open: true, letter, kind: tab });
  const loading = tab === 'sp2dk' ? !notices : !letters;

  const remove = async (x) => {
    if (!confirm(`Hapus surat ${x.letterNumber || ''} (${x.clientName})? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      if (tab === 'sp2dk') await sp2dkAPI.delete(x.id); else await warningLetterAPI.delete(x.id);
      toast.success('Surat dihapus');
      setSelected(null);
      load();
    } catch (e) {
      toast.error(e.message || 'Gagal menghapus');
    }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-2xl text-[15px] text-[#4A4F57]">
          Surat dari kantor pajak untuk klien. Surat yang disebabkan kesalahan staf mengurangi poin KPI pekerjaan terkait.
        </p>
        <Button onClick={() => openForm(null)}>+ Catat surat masuk</Button>
      </div>

      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4">
        <div className="min-w-0 flex-1">
          <PageTabs tabs={tabs} active={tab} onChange={(id) => { setSelected(null); onSubChange(id); }} label="Jenis surat DJP" />
        </div>
        <label className="mb-6">
          <span className="sr-only">Tahun surat</span>
          <select className={`${field} w-auto`} value={year} onChange={(e) => { setYear(e.target.value); setSelected(null); }}>
            <option value="all">Semua tahun</option>
            {years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-start gap-5">
        <section className="min-w-0 flex-[2_1_520px] overflow-hidden rounded-[14px] border border-border bg-card" aria-busy={loading}>
          {loading ? (
            <p className="p-8 text-center text-sm text-muted-foreground">Memuat surat…</p>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center">
              <p className="font-semibold">{tab === 'sp2dk' ? 'Belum ada SP2DK' : 'Belum ada Surat Teguran'}{year !== 'all' ? ` di ${year}` : ''}.</p>
              <p className="mt-1 text-sm text-muted-foreground">Catat surat begitu diterima supaya batas tanggapannya terpantau.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  {tab === 'sp2dk' ? (
                    <tr><th className={`${th} pl-4`}>Klien · nomor</th><th className={th}>Tanggal</th><th className={th}>Batas tanggapan</th><th className={th}>Penyebab</th></tr>
                  ) : (
                    <tr><th className={`${th} pl-4`}>Klien · nomor</th><th className={th}>Tanggal</th><th className={th}>Pekerjaan terkait</th><th className={`${th} text-right`}>Denda</th></tr>
                  )}
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const on = current?.id === r.id;
                    return (
                      <tr key={r.id} onClick={() => setSelected(r.id)} aria-selected={on}
                        className={`cursor-pointer border-b border-[#EFEDE7] last:border-0 ${on ? 'bg-[#F1F8F6]' : 'hover:bg-[#FBFAF7]'}`}>
                        <td className={`${td} pl-4`}>
                          <button type="button" className="text-left font-semibold hover:underline" onClick={() => setSelected(r.id)}>{r.clientName}</button>
                          <div className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{r.letterNumber || 'Tanpa nomor'}</div>
                        </td>
                        <td className={`${td} whitespace-nowrap`}>{fmtDay(r.letterDate)}{r.letterDate?.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${r.letterDate?.slice(0, 4)}` : ''}</td>
                        {tab === 'sp2dk' ? (
                          <>
                            <td className={`${td} whitespace-nowrap`}>
                              {r.open
                                ? <Chip tone={deadlineTone(r.left)}>{fmtDay(r.deadline)} · {relDays(r.left)}</Chip>
                                : <Chip tone="ok">Ditanggapi{r.responseDate ? ` ${fmtDay(r.responseDate)}` : ''}</Chip>}
                            </td>
                            <td className={td}><Chip tone={causeOf(r).tone}>{causeOf(r).text}</Chip></td>
                          </>
                        ) : (
                          <>
                            <td className={td}>{r.jobdeskTitle || <span className="text-muted-foreground">—</span>}</td>
                            <td className={`${td} whitespace-nowrap text-right`}>{r.fineAmount ? rupiah(r.fineAmount) : '—'}</td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {current && (
          <section className="min-w-0 flex-[1_1_340px] rounded-[14px] border border-border bg-card p-6" aria-label="Rincian surat">
            {tab === 'sp2dk'
              ? <Sp2dkPanel key={current.id} n={current} onChanged={() => { setSelected(current.id); load(); }} onEdit={() => openForm(current)} onDelete={canDelete ? () => remove(current) : null} />
              : <TeguranPanel n={current} onEdit={() => openForm(current)} onDelete={canDelete ? () => remove(current) : null} />}
          </section>
        )}
      </div>

      <LetterForm
        open={form.open}
        onOpenChange={(v) => setForm((f) => ({ ...f, open: v }))}
        kind={form.kind}
        letter={form.letter}
        clients={clients}
        onSaved={(k) => { if (k !== tab) onSubChange(k); load(); }}
      />
    </div>
  );
}

function PanelHead({ n }) {
  return (
    <div>
      <h2 className="text-lg font-semibold">{n.clientName}</h2>
      <p className="mt-0.5 text-sm text-[#4A4F57]">{n.letterNumber || 'Tanpa nomor'} · {fmtDay(n.letterDate)} {n.letterDate?.slice(0, 4)}</p>
      {n.description && <p className="mt-2 whitespace-pre-line text-sm">{n.description}</p>}
    </div>
  );
}

function PanelFoot({ onEdit, onDelete }) {
  return (
    <div className="mt-6 flex flex-wrap gap-2 border-t border-[#EFEDE7] pt-4">
      <Button variant="outline" size="sm" onClick={onEdit}>Ubah surat</Button>
      {onDelete && <Button variant="outline" size="sm" className="border-[#E9B8B0] text-[#7A1A10]" onClick={onDelete}>Hapus</Button>}
    </div>
  );
}

function Sp2dkPanel({ n, onChanged, onEdit, onDelete }) {
  const jobs = useClientJobs(n.clientId);
  const staffDefault = n.errorType === 'employee_error' || n.errorType === 'custom' || n.errorType === 'unconfirmed';
  const [jobId, setJobId] = useState(n.jobdeskId || '');
  const [isStaff, setIsStaff] = useState(n.errorType === 'unconfirmed' ? true : staffDefault);
  const [points, setPoints] = useState(String(n.errorType === 'kkp_sampling' ? 5 : n.penaltyPoints ?? 5));
  const [notes, setNotes] = useState(n.confirmationNotes || '');
  const [respDate, setRespDate] = useState(todayKey());
  const [busy, setBusy] = useState(false);

  // PUT sp2dk menimpa semua kolom → kirim nilai lengkap
  const full = (patch) => ({
    clientId: n.clientId, jobdeskId: n.jobdeskId || null, letterDate: n.letterDate, letterNumber: n.letterNumber,
    description: n.description, status: n.status, responseDate: n.responseDate || null, ...patch,
  });

  const setResponded = async (responded) => {
    setBusy(true);
    try {
      await sp2dkAPI.update(n.id, full(responded ? { status: 'responded', responseDate: respDate } : { status: 'pending', responseDate: null }));
      toast.success(responded ? 'SP2DK ditandai sudah ditanggapi' : 'Status tanggapan dibatalkan');
      onChanged();
    } catch (e) {
      toast.error(e.message || 'Gagal menyimpan');
    } finally {
      setBusy(false);
    }
  };

  const confirmCause = async (e) => {
    e.preventDefault();
    const p = Number(points);
    if (isStaff && !(p >= 0 && p <= 100)) return toast.error('Potongan poin 0–100');
    setBusy(true);
    try {
      if ((jobId || null) !== (n.jobdeskId || null)) await sp2dkAPI.update(n.id, full({ jobdeskId: jobId || null }));
      await sp2dkAPI.confirm(n.id, {
        errorType: !isStaff ? 'kkp_sampling' : p === 5 ? 'employee_error' : 'custom',
        penaltyPoints: isStaff ? p : 0,
        confirmationNotes: notes.trim() || null,
      });
      toast.success('Penyebab dikonfirmasi');
      onChanged();
    } catch (err) {
      toast.error(err.message || 'Gagal mengonfirmasi');
    } finally {
      setBusy(false);
    }
  };

  const job = (jobs || []).find((j) => j.id === jobId);
  const missingCurrent = n.jobdeskId && !(jobs || []).some((j) => j.id === n.jobdeskId);

  return (
    <div>
      <PanelHead n={n} />

      <div className="mt-5 rounded-xl border border-border p-4">
        {n.status === 'responded' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm"><b>Sudah ditanggapi</b>{n.responseDate ? ` ${fmtDay(n.responseDate)} ${n.responseDate.slice(0, 4)}` : ''}</p>
            <button type="button" className="text-sm font-semibold text-muted-foreground hover:underline" disabled={busy} onClick={() => setResponded(false)}>Batalkan</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1">
              <label htmlFor="sp-resp" className={label}>Tanggal ditanggapi</label>
              <input id="sp-resp" type="date" className={field} value={respDate} onChange={(e) => setRespDate(e.target.value)} />
            </div>
            <Button disabled={busy || !respDate} onClick={() => setResponded(true)}>Tandai sudah ditanggapi</Button>
          </div>
        )}
      </div>

      <form onSubmit={confirmCause} className="mt-5">
        <h3 className="text-base font-semibold">Konfirmasi penyebab</h3>
        {n.errorType === 'unconfirmed' ? (
          <p className="mt-1 text-[13px] text-[#7A4100]">Belum dikonfirmasi. Sampai dikonfirmasi, surat ini dihitung sebagai kesalahan staf (−5 poin).</p>
        ) : (
          <p className="mt-1 text-[13px] text-muted-foreground">Dikonfirmasi{n.confirmedByName ? ` oleh ${n.confirmedByName}` : ''}. Bisa diubah bila perlu.</p>
        )}

        <label htmlFor="sp-job" className={`${label} mt-4`}>Pekerjaan terkait</label>
        <select id="sp-job" className={field} value={jobId} onChange={(e) => setJobId(e.target.value)}>
          <option value="">{jobs === null ? 'Memuat…' : 'Tidak terkait pekerjaan tertentu'}</option>
          {missingCurrent && <option value={n.jobdeskId}>{n.jobdeskTitle || 'Pekerjaan terpasang'}</option>}
          {(jobs || []).map((j) => <option key={j.id} value={j.id}>{jobOptionLabel(j)}</option>)}
        </select>

        <fieldset className="mt-4">
          <legend className="mb-1 text-sm font-semibold">Apa penyebabnya?</legend>
          {[[true, 'Kesalahan staf', 'Poin pekerjaan terkait dikurangi'], [false, 'Bukan kesalahan staf', 'Data dari klien atau sampling KKP · tanpa potongan']].map(([v, t, h]) => (
            <label key={t} className="flex cursor-pointer items-start gap-2.5 py-2 text-sm">
              <input type="radio" name="sp-cause" className="mt-1 h-4 w-4 accent-[#0F766E]" checked={isStaff === v} onChange={() => setIsStaff(v)} />
              <span><b>{t}</b><br /><span className="text-muted-foreground">{h}</span></span>
            </label>
          ))}
        </fieldset>

        {isStaff && (
          <div className="mt-2">
            <label htmlFor="sp-pt" className={label}>Potongan poin</label>
            <input id="sp-pt" className={field} inputMode="decimal" value={points} onChange={(e) => setPoints(e.target.value.replace(/[^\d.]/g, ''))} />
            <p className="mt-1.5 text-[13px] text-[#4A4F57]">
              {job
                ? <>Poin pekerjaan “{job.title}”{job.assignees?.length ? ` (${job.assignees.map((a) => a.name).join(', ')})` : ''} berkurang {points || 0} dari 100.</>
                : <>Berlaku untuk pekerjaan klien ini di bulan surat. Pilih pekerjaan terkait agar potongannya tepat sasaran.</>}
            </p>
          </div>
        )}

        <label htmlFor="sp-notes" className={`${label} mt-4`}>Catatan <span className="font-normal text-muted-foreground">(opsional)</span></label>
        <textarea id="sp-notes" rows={2} className={`${field} py-2`} value={notes} onChange={(e) => setNotes(e.target.value)} />

        <Button type="submit" className="mt-4 w-full" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan konfirmasi'}</Button>
      </form>

      <PanelFoot onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
}

function TeguranPanel({ n, onEdit, onDelete }) {
  return (
    <div>
      <PanelHead n={n} />
      <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-secondary p-3"><dt className="text-muted-foreground">Denda</dt><dd className="mt-0.5 font-semibold">{n.fineAmount ? rupiah(n.fineAmount) : '—'}</dd></div>
        <div className="rounded-xl bg-secondary p-3"><dt className="text-muted-foreground">Dicatat oleh</dt><dd className="mt-0.5 font-semibold">{n.handledByName || '—'}</dd></div>
      </dl>
      <div className="mt-4 rounded-xl border border-border p-4 text-sm">
        <p className="font-semibold">Dampak ke KPI</p>
        <p className="mt-1 text-[#4A4F57]">
          {n.jobdeskTitle
            ? <>Mengurangi 5 poin pekerjaan “{n.jobdeskTitle}”, juga pekerjaan klien ini di bulan surat.</>
            : <>Mengurangi 5 poin pekerjaan klien ini di bulan surat. Kaitkan ke pekerjaan tertentu lewat “Ubah surat”.</>}
        </p>
      </div>
      <PanelFoot onEdit={onEdit} onDelete={onDelete} />
    </div>
  );
}
