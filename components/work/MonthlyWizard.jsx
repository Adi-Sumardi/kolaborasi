'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { clientAPI, jobdeskAPI, userAPI, workAPI } from '@/lib/api';
import { TASK_TYPE_LABELS } from '@/lib/task-deadline-rule';
import { ADMIN_ROLES, MONTHS, defaultTaskTypes, periodLabel } from './common';

const field = 'min-h-[40px] rounded-[10px] border border-input bg-white px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

function prevPeriod(m, y) {
  return m === 1 ? { m: 12, y: y - 1 } : { m: m - 1, y };
}

/**
 * Satu alur untuk membuat pekerjaan bulanan — menggantikan "Salin bulan lalu"
 * dan "Pilih klien langganan" yang dulu terpisah. Karyawan membuat untuk diri
 * sendiri; admin membagikan ke tim dengan PIC per klien.
 */
export default function MonthlyWizard({ open, onOpenChange, user, onDone }) {
  const isAdmin = ADMIN_ROLES.includes(user.role);
  const now = new Date();
  const [step, setStep] = useState(1);
  const [source, setSource] = useState('clients');
  const [period, setPeriod] = useState({ m: now.getMonth() + 1, y: now.getFullYear() });
  const [rows, setRows] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setRows([]);
    if (isAdmin) {
      userAPI.getList().then((r) => setPeople((r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role)))).catch(() => setPeople([]));
    }
  }, [open, isAdmin]);

  const periods = useMemo(() => {
    const out = [];
    for (let i = -1; i <= 2; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      out.push({ m: d.getMonth() + 1, y: d.getFullYear() });
    }
    return out;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const prev = prevPeriod(period.m, period.y);

  // Langkah 1 → 2: susun daftar usulan
  const buildPreview = async () => {
    setLoading(true);
    try {
      // Pekerjaan yang sudah ada di periode tujuan → jangan digandakan
      const existing = await workAPI.list({ status: 'all', periodMonth: period.m, periodYear: period.y });
      const taken = new Set(existing.items.filter((j) => j.clientId).flatMap((j) => j.assigneeIds.map((a) => `${j.clientId}|${a}`)));
      const takenClient = new Set(existing.items.map((j) => j.clientId).filter(Boolean));

      let next = [];
      if (source === 'copy') {
        const last = await workAPI.list({ status: 'all', periodMonth: prev.m, periodYear: prev.y });
        next = last.items.map((j) => {
          const pic = isAdmin ? j.assigneeIds : [user.id];
          const dup = j.clientId && pic.some((a) => taken.has(`${j.clientId}|${a}`));
          return {
            key: j.id, clientId: j.clientId, clientName: j.client || '—',
            title: j.title, taskTypes: j.tasks.map((t) => t.type), pic,
            include: !dup, existing: dup,
          };
        });
      } else {
        const [res, ov] = await Promise.all([
          clientAPI.getAll({ all: true }),
          isAdmin ? clientAPI.overview().catch(() => ({ byClient: {} })) : Promise.resolve({ byClient: {} }),
        ]);
        next = (res.clients || []).filter((c) => c.isActive !== false).map((c) => {
          // PIC resmi bila ada; selain itu orang terakhir yang mengerjakan klien ini
          const primary = (c.assignments || []).find((a) => a.isPrimary) || (c.assignments || [])[0]
            || (ov.byClient?.[c.id]?.jobPics || [])[0];
          const pic = isAdmin ? (primary ? [primary.userId] : []) : [user.id];
          const dup = isAdmin ? takenClient.has(c.id) : taken.has(`${c.id}|${user.id}`);
          return {
            key: c.id, clientId: c.id, clientName: c.name,
            title: `Pelaporan ${c.name}`, taskTypes: defaultTaskTypes(c), pic,
            include: !dup, existing: dup,
          };
        });
      }
      next.sort((a, b) => Number(a.existing) - Number(b.existing) || a.clientName.localeCompare(b.clientName));
      setRows(next);
      setStep(2);
    } catch (err) {
      toast.error(err.message || 'Gagal menyiapkan daftar');
    } finally {
      setLoading(false);
    }
  };

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const chosen = rows.filter((r) => r.include && !r.existing);
  const missingPic = chosen.filter((r) => r.pic.length === 0);

  const save = async () => {
    if (missingPic.length) return toast.error(`${missingPic.length} klien belum punya PIC`);
    setSaving(true);
    try {
      const jobdesks = chosen.map((r) => ({
        title: r.title,
        description: source === 'copy' ? `Disalin dari periode ${periodLabel(prev.m, prev.y)}` : 'Dibuat dari daftar klien',
        assignedTo: r.pic,
        priority: 'medium',
        clientId: r.clientId,
        periodMonth: period.m,
        periodYear: period.y,
        taskTypes: r.taskTypes,
      }));
      await jobdeskAPI.bulkCreate(jobdesks);
      toast.success(`${jobdesks.length} pekerjaan dibuat untuk periode ${periodLabel(period.m, period.y)}`);
      onOpenChange(false);
      onDone?.();
    } catch (err) {
      toast.error(err.message || 'Gagal membuat pekerjaan');
    } finally {
      setSaving(false);
    }
  };

  const Steps = (
    <ol className="mb-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {['Pilih sumber', 'Periksa & atur', 'Buat'].map((s, i) => {
        const n = i + 1;
        const done = step > n;
        const cur = step === n;
        return (
          <li key={s} className={`flex items-center gap-2 ${cur ? 'font-semibold' : 'text-muted-foreground'}`} aria-current={cur ? 'step' : undefined}>
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${done ? 'bg-primary text-white' : cur ? 'border-2 border-primary text-primary' : 'bg-secondary'}`}>
              {done ? '✓' : n}
            </span>
            {s}
          </li>
        );
      })}
    </ol>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">
            {isAdmin ? 'Bagikan pekerjaan bulanan' : 'Buat pekerjaan bulan ini'}
          </DialogTitle>
          <DialogDescription>Buat banyak pekerjaan sekaligus, lalu periksa sebelum disimpan.</DialogDescription>
        </DialogHeader>
        {Steps}

        {step === 1 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="wz-period" className="mb-1.5 block text-sm font-semibold">Periode pajak</label>
              <select
                id="wz-period"
                className={`${field} min-h-[44px] w-full max-w-xs text-[15px]`}
                value={`${period.m}-${period.y}`}
                onChange={(e) => { const [m, y] = e.target.value.split('-').map(Number); setPeriod({ m, y }); }}
              >
                {periods.map((p) => <option key={`${p.m}-${p.y}`} value={`${p.m}-${p.y}`}>{MONTHS[p.m - 1]} {p.y}</option>)}
              </select>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Sumber</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { id: 'clients', title: isAdmin ? 'Dari daftar klien aktif' : 'Dari klien saya', text: 'Satu pekerjaan per klien. Jenis pajak diisi otomatis sesuai profil klien (PKP, UMKM).' },
                  { id: 'copy', title: `Salin dari ${periodLabel(prev.m, prev.y)}`, text: 'Ulangi pekerjaan periode sebelumnya dengan klien, PIC, dan jenis pajak yang sama.' },
                ].map((o) => (
                  <label key={o.id} className={`flex cursor-pointer gap-3 rounded-xl border p-4 ${source === o.id ? 'border-2 border-primary bg-[#F1F8F6]' : 'border-input bg-white'}`}>
                    <input type="radio" name="wz-source" className="mt-1 accent-[#0F766E]" checked={source === o.id} onChange={() => setSource(o.id)} />
                    <span><b className="text-[15px]">{o.title}</b><br /><span className="text-sm text-[#4A4F57]">{o.text}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <Button variant="secondary" onClick={() => onOpenChange(false)}>Batal</Button>
              <Button onClick={buildPreview} disabled={loading}>{loading ? 'Menyiapkan…' : 'Lanjut →'}</Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary px-4 py-3 text-sm">
              <span><b>{chosen.length} pekerjaan</b> akan dibuat untuk periode {periodLabel(period.m, period.y)}</span>
              {missingPic.length > 0 && <span className="font-semibold text-[#7A4100]">{missingPic.length} klien belum punya PIC — wajib diisi</span>}
            </div>
            {rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {source === 'copy' ? `Tidak ada pekerjaan di periode ${periodLabel(prev.m, prev.y)}.` : 'Belum ada klien yang ditugaskan.'}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      <th scope="col" className="w-10 px-3 py-2.5"><span className="sr-only">Ikut dibuat</span></th>
                      <th scope="col" className="px-3 py-2.5">Klien</th>
                      <th scope="col" className="px-3 py-2.5">Jenis tugas</th>
                      {isAdmin && <th scope="col" className="px-3 py-2.5">PIC</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key} className={`border-b border-[#EFEDE7] ${r.existing ? 'text-muted-foreground' : r.include && r.pic.length === 0 ? 'bg-[#FFF8EE]' : ''}`}>
                        <td className="px-3 py-2.5">
                          <input type="checkbox" aria-label={`Buat untuk ${r.clientName}`} className="h-4 w-4 accent-[#0F766E]"
                            checked={r.include && !r.existing} disabled={r.existing} onChange={(e) => update(r.key, { include: e.target.checked })} />
                        </td>
                        <td className="px-3 py-2.5">
                          <p className="font-semibold">{r.clientName}</p>
                          {r.existing && <p className="text-xs">Sudah ada di periode ini</p>}
                        </td>
                        <td className="px-3 py-2.5 text-[13px]">
                          {r.taskTypes.length ? r.taskTypes.map((t) => TASK_TYPE_LABELS[t] || t).join(' · ') : <span className="text-muted-foreground">— (isi nanti)</span>}
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-2.5">
                            <select aria-label={`PIC ${r.clientName}`} className={`${field} ${r.include && !r.existing && r.pic.length === 0 ? 'border-[#D99A3D]' : ''}`}
                              value={r.pic[0] || ''} disabled={r.existing}
                              onChange={(e) => update(r.key, { pic: e.target.value ? [e.target.value] : [] })}>
                              <option value="">— pilih PIC —</option>
                              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                            </select>
                            {r.pic.length > 1 && <p className="mt-1 text-xs text-muted-foreground">+{r.pic.length - 1} orang lain</p>}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-muted-foreground">Jenis tugas bisa diubah per pekerjaan setelah dibuat.</p>
            <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
              <Button variant="secondary" onClick={() => setStep(1)}>← Kembali</Button>
              <Button onClick={() => setStep(3)} disabled={chosen.length === 0 || missingPic.length > 0}>
                Lanjut: tinjau {chosen.length} pekerjaan →
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <p className="text-[15px]">
              <b>{chosen.length} pekerjaan</b> untuk periode <b>{periodLabel(period.m, period.y)}</b> akan dibuat
              {isAdmin ? ` dan dibagikan ke ${new Set(chosen.flatMap((r) => r.pic)).size} orang. Mereka akan menerima notifikasi.` : ' untuk Anda.'}
            </p>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border p-3 text-sm">
              {chosen.map((r) => (
                <li key={r.key} className="flex justify-between gap-3">
                  <span className="truncate">{r.title}</span>
                  {isAdmin && <span className="text-muted-foreground">{people.find((p) => p.id === r.pic[0])?.name || ''}</span>}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap justify-between gap-2 border-t border-border pt-4">
              <Button variant="secondary" onClick={() => setStep(2)}>← Kembali</Button>
              <Button onClick={save} disabled={saving}>{saving ? 'Membuat…' : `Buat ${chosen.length} pekerjaan`}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
