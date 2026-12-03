'use client';

// Form catat / ubah surat DJP (SP2DK atau Surat Teguran).

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { sp2dkAPI, warningLetterAPI } from '@/lib/api';
import { fmtDay } from '@/components/dashboard/parts';
import { useClientJobs, jobOptionLabel, todayKey, addDays } from './common';

const field = 'w-full min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const label = 'mb-1.5 block text-sm font-semibold';

/**
 * kind: 'sp2dk' | 'teguran' (bawaan saat mencatat baru)
 * letter: data surat (mode ubah) atau null
 */
export default function LetterForm({ open, onOpenChange, kind: initialKind = 'sp2dk', letter = null, clients, onSaved }) {
  const isEdit = !!letter;
  const [kind, setKind] = useState(initialKind);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const jobs = useClientJobs(open ? form.clientId : null);

  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setForm({
      clientId: letter?.clientId || '',
      jobdeskId: letter?.jobdeskId || '',
      letterDate: letter?.letterDate || todayKey(),
      letterNumber: letter?.letterNumber || '',
      description: letter?.description || '',
      fineAmount: letter?.fineAmount ? String(Math.round(letter.fineAmount)) : '',
    });
  }, [open, letter, initialKind]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.clientId) return toast.error('Pilih klien');
    if (!form.letterNumber.trim()) return toast.error('Nomor surat wajib diisi');
    if (!form.letterDate) return toast.error('Tanggal surat wajib diisi');
    setSaving(true);
    try {
      const base = {
        clientId: form.clientId,
        jobdeskId: form.jobdeskId || null,
        letterDate: form.letterDate,
        letterNumber: form.letterNumber.trim(),
        description: form.description.trim(),
      };
      if (kind === 'sp2dk') {
        if (isEdit) {
          // PUT sp2dk menimpa response_date & status → kirim nilai yang ada
          await sp2dkAPI.update(letter.id, { ...base, status: letter.status, responseDate: letter.responseDate || null });
        } else {
          await sp2dkAPI.create(base);
        }
      } else {
        const payload = { ...base, fineAmount: form.fineAmount === '' ? 0 : Number(form.fineAmount) };
        if (isEdit) await warningLetterAPI.update(letter.id, payload);
        else await warningLetterAPI.create(payload);
      }
      toast.success(isEdit ? 'Surat diperbarui' : 'Surat dicatat');
      onOpenChange(false);
      onSaved?.(kind);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan surat');
    } finally {
      setSaving(false);
    }
  };

  // Pekerjaan yang sedang terpasang tetap muncul walau sudah di luar daftar terbaru
  const jobList = jobs || [];
  const missingCurrent = letter?.jobdeskId && form.jobdeskId === letter.jobdeskId && !jobList.some((j) => j.id === letter.jobdeskId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{isEdit ? 'Ubah surat' : 'Catat surat masuk'}</DialogTitle>
          <DialogDescription>
            {kind === 'sp2dk'
              ? 'SP2DK harus ditanggapi paling lambat 14 hari sejak tanggal surat.'
              : 'Surat Teguran mengurangi 5 poin KPI pekerjaan terkait.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {!isEdit && (
            <fieldset>
              <legend className={label}>Jenis surat</legend>
              <div className="flex overflow-hidden rounded-[10px] border border-input" role="group">
                {[['sp2dk', 'SP2DK'], ['teguran', 'Surat Teguran']].map(([k, t]) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
                    className={`min-h-[44px] flex-1 px-4 text-[15px] font-semibold ${kind === k ? 'bg-[#1A1D21] text-white' : 'bg-white text-[#3A3F46]'}`}>{t}</button>
                ))}
              </div>
            </fieldset>
          )}
          <div>
            <label htmlFor="lf-client" className={label}>Klien</label>
            <select id="lf-client" className={field} value={form.clientId || ''} onChange={(e) => set({ clientId: e.target.value, jobdeskId: '' })} required>
              <option value="">Pilih klien…</option>
              {(clients || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.isActive === false ? ' (nonaktif)' : ''}</option>)}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lf-date" className={label}>Tanggal surat</label>
              <input id="lf-date" type="date" className={field} value={form.letterDate || ''} onChange={(e) => set({ letterDate: e.target.value })} required />
              {kind === 'sp2dk' && form.letterDate && (
                <p className="mt-1 text-xs text-muted-foreground">Batas tanggapan {fmtDay(addDays(form.letterDate, 14))}</p>
              )}
            </div>
            <div>
              <label htmlFor="lf-no" className={label}>Nomor surat</label>
              <input id="lf-no" className={field} value={form.letterNumber || ''} onChange={(e) => set({ letterNumber: e.target.value })} placeholder="S-01234/WPJ.07/KP.05/2026" required />
            </div>
          </div>
          <div>
            <label htmlFor="lf-job" className={label}>Pekerjaan terkait <span className="font-normal text-muted-foreground">(opsional)</span></label>
            <select id="lf-job" className={field} value={form.jobdeskId || ''} onChange={(e) => set({ jobdeskId: e.target.value })} disabled={!form.clientId}>
              <option value="">{!form.clientId ? 'Pilih klien dulu' : jobs === null ? 'Memuat…' : 'Tidak terkait pekerjaan tertentu'}</option>
              {missingCurrent && <option value={letter.jobdeskId}>{letter.jobdeskTitle || 'Pekerjaan terpasang'}</option>}
              {jobList.map((j) => <option key={j.id} value={j.id}>{jobOptionLabel(j)}</option>)}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">Poin KPI yang dikurangi adalah poin pekerjaan ini (dan pekerjaan klien ini di bulan surat).</p>
          </div>
          {kind === 'teguran' && (
            <div>
              <label htmlFor="lf-fine" className={label}>Denda (Rp)</label>
              <input id="lf-fine" className={field} inputMode="numeric" value={form.fineAmount || ''} onChange={(e) => set({ fineAmount: e.target.value.replace(/\D/g, '') })} placeholder="0" />
              {form.fineAmount && <p className="mt-1 text-xs text-muted-foreground">Rp {Number(form.fineAmount).toLocaleString('id-ID')}</p>}
            </div>
          )}
          <div>
            <label htmlFor="lf-desc" className={label}>Keterangan</label>
            <textarea id="lf-desc" rows={3} className={`${field} py-2`} value={form.description || ''} onChange={(e) => set({ description: e.target.value })}
              placeholder={kind === 'sp2dk' ? 'Data yang diminta DJP…' : 'Kewajiban yang terlambat / belum dilaporkan…'} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
