'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { clientAPI } from '@/lib/api';

const field = 'w-full min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const label = 'mb-1.5 block text-sm font-semibold';

const EMPTY = {
  name: '', groupName: '', npwp: '', address: '', contactPerson: '', phone: '', email: '',
  isPkp: false, isUmkm: false, isActive: true,
};

/** Form tambah / ubah klien. client: data (mode ubah) atau null. */
export default function ClientForm({ open, onOpenChange, client = null, onSaved }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const isEdit = !!client;

  useEffect(() => {
    if (!open) return;
    setForm(client ? {
      name: client.name || '', groupName: client.groupName || '', npwp: client.npwp || '',
      address: client.address || '', contactPerson: client.contactPerson || '', phone: client.phone || '',
      email: client.email || '', isPkp: !!client.isPkp, isUmkm: !!client.isUmkm, isActive: client.isActive !== false,
    } : EMPTY);
  }, [open, client]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Nama klien wajib diisi');
    if (form.npwp && form.npwp.replace(/\D/g, '').length < 15) return toast.error('NPWP minimal 15 digit');
    setSaving(true);
    try {
      const res = isEdit ? await clientAPI.update(client.id, form) : await clientAPI.create(form);
      toast.success(isEdit ? 'Data klien diperbarui' : 'Klien ditambahkan');
      onOpenChange(false);
      onSaved?.(res?.client?.id || client?.id);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan klien');
    } finally {
      setSaving(false);
    }
  };

  const input = (key, text, props = {}) => (
    <div>
      <label htmlFor={`cf-${key}`} className={label}>{text}</label>
      <input id={`cf-${key}`} className={field} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{isEdit ? 'Ubah data klien' : 'Klien baru'}</DialogTitle>
          <DialogDescription>Status PKP dan UMKM menentukan jenis pajak bawaan saat pekerjaan bulanan dibuat.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {input('name', 'Nama klien', { required: true, placeholder: 'PT Contoh Sejahtera' })}
            {input('groupName', 'Group PT (opsional)')}
            {input('npwp', 'NPWP', { placeholder: '00.000.000.0-000.000', inputMode: 'numeric' })}
            {input('contactPerson', 'Kontak')}
            {input('phone', 'Telepon', { type: 'tel' })}
            {input('email', 'Email', { type: 'email' })}
          </div>
          <div>
            <label htmlFor="cf-address" className={label}>Alamat</label>
            <textarea id="cf-address" rows={2} className={`${field} py-2`} value={form.address} onChange={(e) => set({ address: e.target.value })} />
          </div>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="sr-only">Status pajak</legend>
            {[['isPkp', 'PKP (wajib PPN)'], ['isUmkm', 'UMKM (PPh Final 0,5%)'], ['isActive', 'Klien aktif']].map(([k, t]) => (
              <label key={k} className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-[10px] border px-3.5 ${form[k] ? 'border-primary bg-[#F1F8F6]' : 'border-input bg-white'}`}>
                <input type="checkbox" className="h-4 w-4 accent-[#0F766E]" checked={form[k]} onChange={(e) => set({ [k]: e.target.checked })} />
                <span className="text-[15px]">{t}</span>
              </label>
            ))}
          </fieldset>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : isEdit ? 'Simpan' : 'Tambah klien'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
