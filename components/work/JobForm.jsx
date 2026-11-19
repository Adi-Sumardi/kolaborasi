'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { clientAPI, jobdeskAPI, userAPI } from '@/lib/api';
import { ADMIN_ROLES, MONTHS, TASK_OPTIONS, defaultTaskTypes, taskDue } from './common';
import { fmtDay } from '@/components/dashboard/parts';

const field = 'w-full min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const label = 'mb-1.5 block text-sm font-semibold';

/**
 * Form buat / ubah pekerjaan.
 * job: data detail (mode ubah) atau null (mode buat).
 */
export default function JobForm({ open, onOpenChange, user, job = null, onSaved }) {
  const isEdit = !!job;
  const canAssign = ADMIN_ROLES.includes(user.role);
  const now = new Date();

  const [clients, setClients] = useState([]);
  const [people, setPeople] = useState([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm({
      title: job?.title || '',
      description: job?.description || '',
      clientId: job?.clientId || '',
      periodMonth: job?.periodMonth || now.getMonth() + 1,
      periodYear: job?.periodYear || now.getFullYear(),
      taskTypes: job?.taskTypes || defaultTaskTypes(null),
      rekapLaporanDeadline: job?.rekapLaporanDeadline ? String(job.rekapLaporanDeadline).slice(0, 10) : '',
      dueDate: job?.dueDate ? String(job.dueDate).slice(0, 10) : '',
      assignedTo: job?.assignedTo || (canAssign ? [] : [user.id]),
    });
    clientAPI.getAll({ all: true }).then((r) => setClients((r.clients || []).filter((c) => c.isActive !== false))).catch(() => setClients([]));
    if (canAssign) {
      userAPI.getList().then((r) => setPeople((r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role)))).catch(() => setPeople([]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, job?.id]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const years = useMemo(() => [now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1], []); // eslint-disable-line react-hooks/exhaustive-deps

  const pickClient = (id) => {
    const c = clients.find((x) => x.id === id);
    // Klien baru dipilih saat membuat: sesuaikan jenis tugas & judul bawaan
    set({
      clientId: id,
      ...(!isEdit && c ? { taskTypes: defaultTaskTypes(c), title: form.title || `Pelaporan ${c.name}` } : {}),
    });
  };

  const toggleTask = (id) => set({ taskTypes: form.taskTypes.includes(id) ? form.taskTypes.filter((t) => t !== id) : [...form.taskTypes, id] });
  const togglePerson = (id) => set({ assignedTo: form.assignedTo.includes(id) ? form.assignedTo.filter((x) => x !== id) : [...form.assignedTo, id] });

  const submit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Judul pekerjaan wajib diisi');
    if (canAssign && form.assignedTo.length === 0) return toast.error('Pilih minimal satu orang yang mengerjakan');
    if (form.taskTypes.includes('rekap_laporan') && !form.rekapLaporanDeadline) {
      return toast.error('Isi tenggat untuk Rekap Laporan');
    }
    setSaving(true);
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description,
        clientId: form.clientId || null,
        periodMonth: Number(form.periodMonth),
        periodYear: Number(form.periodYear),
        taskTypes: form.taskTypes,
        rekapLaporanDeadline: form.taskTypes.includes('rekap_laporan') ? form.rekapLaporanDeadline : null,
        dueDate: form.dueDate || null,
        ...(canAssign ? { assignedTo: form.assignedTo } : isEdit ? {} : { assignedTo: [user.id] }),
      };
      const res = isEdit ? await jobdeskAPI.update(job.id, payload) : await jobdeskAPI.create(payload);
      toast.success(isEdit ? 'Pekerjaan diperbarui' : 'Pekerjaan dibuat');
      onOpenChange(false);
      onSaved?.(res?.jobdesk?.id || job?.id);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan pekerjaan');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{isEdit ? 'Ubah pekerjaan' : 'Pekerjaan baru'}</DialogTitle>
          <DialogDescription>
            Tenggat tiap jenis pajak dihitung otomatis dari periode: PPh tgl 20, PPN tgl 28 + 7 hari, Billing tgl 13 bulan berikutnya.
          </DialogDescription>
        </DialogHeader>

        {form && (
          <form onSubmit={submit} className="space-y-5">
            <div>
              <label htmlFor="jf-client" className={label}>Klien</label>
              <select id="jf-client" className={field} value={form.clientId} onChange={(e) => pickClient(e.target.value)}>
                <option value="">— Tanpa klien —</option>
                {clients.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isPkp ? ' · PKP' : ''}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="jf-title" className={label}>Judul</label>
              <input id="jf-title" className={field} value={form.title} onChange={(e) => set({ title: e.target.value })} placeholder="mis. Pelaporan PT Contoh" required />
            </div>

            <fieldset>
              <legend className={label}>Periode pajak</legend>
              <div className="flex gap-3">
                <label className="sr-only" htmlFor="jf-month">Bulan</label>
                <select id="jf-month" className={field} value={form.periodMonth} onChange={(e) => set({ periodMonth: Number(e.target.value) })}>
                  {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                </select>
                <label className="sr-only" htmlFor="jf-year">Tahun</label>
                <select id="jf-year" className={`${field} max-w-[130px]`} value={form.periodYear} onChange={(e) => set({ periodYear: Number(e.target.value) })}>
                  {years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            </fieldset>

            <fieldset>
              <legend className={label}>Jenis tugas & tenggat</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {TASK_OPTIONS.map((t) => {
                  const on = form.taskTypes.includes(t.id);
                  const due = t.id === 'rekap_laporan' ? form.rekapLaporanDeadline : taskDue(t.id, form.periodMonth, form.periodYear);
                  return (
                    <label key={t.id} className={`flex min-h-[52px] cursor-pointer items-start gap-3 rounded-[10px] border p-3 ${on ? 'border-primary bg-[#F1F8F6]' : 'border-input bg-white'}`}>
                      <input type="checkbox" className="mt-1 h-4 w-4 accent-[#0F766E]" checked={on} onChange={() => toggleTask(t.id)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-medium">{t.label}</span>
                        <span className="block text-xs text-muted-foreground">{t.hint}{due ? ` · tenggat ${fmtDay(due)}` : ''}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {form.taskTypes.includes('rekap_laporan') && (
                <div className="mt-3">
                  <label htmlFor="jf-rekap" className={label}>Tenggat Rekap Laporan</label>
                  <input id="jf-rekap" type="date" className={field} value={form.rekapLaporanDeadline} onChange={(e) => set({ rekapLaporanDeadline: e.target.value })} />
                </div>
              )}
            </fieldset>

            {canAssign && (
              <fieldset>
                <legend className={label}>Dikerjakan oleh</legend>
                <div className="grid max-h-48 gap-1 overflow-y-auto rounded-[10px] border border-input p-2 sm:grid-cols-2">
                  {people.length === 0 && <p className="p-2 text-sm text-muted-foreground">Memuat…</p>}
                  {people.map((p) => (
                    <label key={p.id} className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-secondary">
                      <input type="checkbox" className="h-4 w-4 accent-[#0F766E]" checked={form.assignedTo.includes(p.id)} onChange={() => togglePerson(p.id)} />
                      <span className="text-[15px]">{p.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            <div>
              <label htmlFor="jf-desc" className={label}>Catatan untuk yang mengerjakan <span className="font-normal text-muted-foreground">(opsional)</span></label>
              <textarea id="jf-desc" rows={3} className={`${field} py-2`} value={form.description} onChange={(e) => set({ description: e.target.value })} />
            </div>

            <details>
              <summary className="cursor-pointer text-sm font-semibold text-primary">Tenggat khusus untuk seluruh pekerjaan (opsional)</summary>
              <p className="mt-2 text-xs text-muted-foreground">Bila diisi, tanggal ini dipakai sebagai tenggat utama pekerjaan.</p>
              <input type="date" aria-label="Tenggat khusus" className={`${field} mt-2`} value={form.dueDate} onChange={(e) => set({ dueDate: e.target.value })} />
            </details>

            <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : isEdit ? 'Simpan perubahan' : 'Buat pekerjaan'}</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
