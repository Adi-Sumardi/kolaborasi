'use client';

// Billing klien (desain canvas "Billing"): satu baris per klien per periode,
// satu tombol sesuai tahap berikutnya, rincian & dokumen di dialog.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { billingAPI } from '@/lib/api';
import { Chip, fmtDay } from '@/components/dashboard/parts';
import { MONTHS, recentPeriods } from '@/components/work/common';

const field = 'min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const label = 'mb-1.5 block text-sm font-semibold';

/** Tanggal hari ini (zona waktu perangkat, WIB di kantor) sebagai YYYY-MM-DD */
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const rupiah = (v) => (v == null || v === '' ? '—' : `Rp ${Number(v).toLocaleString('id-ID')}`);

/** Status tampilan satu record: dipakai untuk chip, filter, dan tombol */
function stageOf(r, today) {
  if (r.status === 'paid') return { key: 'paid', tone: 'ok', text: r.payment_received_date ? `Lunas ${fmtDay(r.payment_received_date)}` : 'Lunas' };
  if (r.status === 'sent') {
    const late = r.payment_due_date && today > r.payment_due_date;
    return late
      ? { key: 'sent', late: true, tone: 'danger', text: `Belum dibayar · lewat ${daysBetween(r.payment_due_date, today)} hari` }
      : { key: 'sent', tone: 'info', text: 'Terkirim' };
  }
  const left = r.billing_due_date ? daysBetween(today, r.billing_due_date) : null;
  if (left != null && left < 0) return { key: 'pending', late: true, tone: 'danger', text: `Belum dikirim · lewat ${-left} hari` };
  return { key: 'pending', tone: left != null && left <= 3 ? 'warn' : 'muted', text: 'Belum dikirim' };
}

const FILTERS = [
  { id: 'all', label: 'Semua' },
  { id: 'pending', label: 'Belum dikirim', color: 'text-[#7A4100]' },
  { id: 'sent', label: 'Terkirim, belum bayar' },
  { id: 'paid', label: 'Lunas', color: 'text-[#0B4F4A]' },
  { id: 'late', label: 'Terlambat', color: 'text-[#7A1A10]' },
];

// Invoice dikirim tgl 13 bulan berikutnya → bawaan: periode bulan lalu
function defaultPeriod() {
  const d = new Date();
  const x = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  return `${x.getMonth() + 1}-${x.getFullYear()}`;
}

/** Tombol unggah file tersembunyi di balik tombol berlabel */
function UploadButton({ rec, fileType, children, variant = 'default', size = 'sm', onDone, className = '' }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const accept = fileType === 'invoice_pdf' ? 'application/pdf' : 'image/png,image/jpeg,image/webp,application/pdf';
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('fileType', fileType);
      const res = await billingAPI.uploadFile(rec.id, fd);
      toast.success(fileType === 'invoice_pdf' ? 'PDF invoice tersimpan' : 'Bukti kirim tersimpan, billing ditandai terkirim');
      onDone?.(res.billingRecord);
    } catch (e) {
      toast.error(e.message || 'Gagal mengunggah file');
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  };
  return (
    <>
      <Button type="button" size={size} variant={variant} disabled={busy} className={className} onClick={() => ref.current?.click()}>
        {busy ? 'Mengunggah…' : children}
      </Button>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </>
  );
}

export default function BillingPage({ user }) {
  const [period, setPeriod] = useState(defaultPeriod);
  const [records, setRecords] = useState(null);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState(null);
  const today = todayKey();
  const [pm, py] = period.split('-').map(Number);
  const periods = useMemo(() => recentPeriods(13), []);
  const canDelete = ['super_admin', 'owner'].includes(user?.role);

  const load = useCallback(async () => {
    try {
      const res = await billingAPI.getAll({ periodMonth: pm, periodYear: py });
      setRecords(res.billingRecords || []);
    } catch (e) {
      toast.error(e.message || 'Gagal memuat billing');
      setRecords([]);
    }
  }, [pm, py]);

  useEffect(() => { setRecords(null); load(); }, [load]);

  const merge = (upd) => upd && setRecords((rs) => rs.map((r) => (r.id === upd.id ? { ...r, ...upd } : r)));

  const rows = useMemo(() => (records || []).map((r) => ({ ...r, stage: stageOf(r, today) })), [records, today]);
  const counts = useMemo(() => ({
    all: rows.length,
    pending: rows.filter((r) => r.stage.key === 'pending').length,
    sent: rows.filter((r) => r.stage.key === 'sent').length,
    paid: rows.filter((r) => r.stage.key === 'paid').length,
    late: rows.filter((r) => r.stage.late).length,
  }), [rows]);

  const shown = rows
    .filter((r) => (filter === 'all' ? true : filter === 'late' ? r.stage.late : r.stage.key === filter))
    .filter((r) => !q || `${r.client_name} ${r.invoice_number || ''} ${r.pic_name || ''}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => {
      const order = { pending: 0, sent: 1, paid: 2 };
      return (b.stage.late ? 1 : 0) - (a.stage.late ? 1 : 0) || order[a.stage.key] - order[b.stage.key] || (a.client_name || '').localeCompare(b.client_name || '');
    });

  const createAll = async () => {
    setBusy(true);
    try {
      const res = await billingAPI.bulkCreate(pm, py);
      toast.success(res.created ? `${res.created} billing dibuat untuk ${MONTHS[pm - 1]} ${py}` : 'Semua klien aktif sudah punya billing periode ini');
      load();
    } catch (e) {
      toast.error(e.message || 'Gagal membuat billing');
    } finally {
      setBusy(false);
    }
  };

  const quick = async (rec, patch, msg) => {
    try {
      const res = await billingAPI.update(rec.id, patch);
      merge(res.billingRecord);
      toast.success(msg);
    } catch (e) {
      toast.error(e.message || 'Gagal menyimpan');
    }
  };

  const openRec = rows.find((r) => r.id === openId) || null;
  const sendDue = `13 ${MONTHS[pm % 12]}${pm === 12 ? ` ${py + 1}` : ''}`;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-2xl text-[15px] text-[#4A4F57]">
          Invoice jasa per klien. Aturan kantor: invoice periode {MONTHS[pm - 1]} dikirim paling lambat <b>{sendDue}</b>, dibayar klien paling lambat tanggal 20.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <label>
            <span className="sr-only">Periode</span>
            <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
              {periods.map((p) => <option key={`${p.month}-${p.year}`} value={`${p.month}-${p.year}`}>{p.label}</option>)}
            </select>
          </label>
          <Button variant="outline" disabled={busy || !records} onClick={createAll}>
            {busy ? 'Membuat…' : 'Buat billing semua klien aktif'}
          </Button>
        </div>
      </div>

      <div role="group" aria-label="Filter status" className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {FILTERS.map((f) => {
          const on = filter === f.id;
          return (
            <button key={f.id} type="button" aria-pressed={on} onClick={() => setFilter(f.id)}
              className={`rounded-xl bg-white px-4 py-3 text-left text-sm transition-colors ${on ? 'border-2 border-[#1A1D21]' : 'border border-border hover:bg-secondary'}`}>
              {f.label}
              <b className={`mt-1 block font-display text-[26px] leading-tight ${f.color || ''}`}>{records ? counts[f.id] : '…'}</b>
            </button>
          );
        })}
      </div>

      <section className="mt-4 overflow-hidden rounded-[14px] border border-border bg-card" aria-busy={!records}>
        <div className="flex flex-wrap items-center gap-3 border-b border-[#EFEDE7] px-4 py-3">
          <label className="flex min-w-[220px] flex-1">
            <span className="sr-only">Cari</span>
            <input type="search" className={`${field} w-full`} placeholder="Cari klien, nomor invoice, atau PIC" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        {!records ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Memuat billing…</p>
        ) : records.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-semibold">Belum ada billing untuk {MONTHS[pm - 1]} {py}.</p>
            <p className="mt-1 text-sm text-muted-foreground">Tekan “Buat billing semua klien aktif” untuk membuat satu baris per klien sekaligus.</p>
          </div>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Tidak ada billing yang cocok dengan filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="border-b border-border px-4 py-2.5">Klien</th>
                  <th className="border-b border-border px-3 py-2.5">Invoice</th>
                  <th className="border-b border-border px-3 py-2.5 text-right">Nominal</th>
                  <th className="border-b border-border px-3 py-2.5">Dikirim</th>
                  <th className="border-b border-border px-3 py-2.5">Jatuh tempo bayar</th>
                  <th className="border-b border-border px-3 py-2.5">Status</th>
                  <th className="border-b border-border px-3 py-2.5">Langkah berikutnya</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={`border-b border-[#EFEDE7] last:border-0 ${r.stage.late ? 'bg-[#FDF3F1]' : ''}`}>
                    <td className="px-4 py-3">
                      <button type="button" className="text-left font-semibold hover:underline" onClick={() => setOpenId(r.id)}>{r.client_name}</button>
                      {r.pic_name && <div className="text-[13px] text-muted-foreground">PIC {r.pic_name}</div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">{r.invoice_number || '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">{rupiah(r.amount)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{r.billing_sent_date ? fmtDay(r.billing_sent_date) : '—'}</td>
                    <td className="whitespace-nowrap px-3 py-3">{r.status === 'pending' ? '—' : fmtDay(r.payment_due_date)}</td>
                    <td className="px-3 py-3"><Chip tone={r.stage.tone}>{r.stage.text}</Chip></td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <div className="flex items-center gap-2">
                        {r.status === 'pending' && (
                          <UploadButton rec={r} fileType="email_screenshot" onDone={merge}>Unggah bukti &amp; tandai terkirim</UploadButton>
                        )}
                        {r.status === 'sent' && (
                          <Button size="sm" variant="outline" onClick={() => quick(r, { paymentReceivedDate: todayKey() }, `${r.client_name} ditandai lunas`)}>Tandai lunas</Button>
                        )}
                        {r.status === 'paid' && (r.invoice_pdf_url || r.email_screenshot_url) && (
                          <a className="font-semibold text-primary hover:underline" href={r.invoice_pdf_url || r.email_screenshot_url} target="_blank" rel="noopener noreferrer">
                            {r.invoice_pdf_url ? 'Lihat PDF' : 'Lihat bukti'}
                          </a>
                        )}
                        <button type="button" className="text-[13px] font-semibold text-muted-foreground hover:text-foreground hover:underline" onClick={() => setOpenId(r.id)}>Rincian</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <BillingDetail
        rec={openRec}
        open={!!openRec}
        onOpenChange={(v) => !v && setOpenId(null)}
        onSaved={merge}
        onDeleted={(id) => { setRecords((rs) => rs.filter((r) => r.id !== id)); setOpenId(null); }}
        canDelete={canDelete}
      />
    </div>
  );
}

function BillingDetail({ rec, open, onOpenChange, onSaved, onDeleted, canDelete }) {
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!rec) return;
    setForm({
      invoiceNumber: rec.invoice_number || '',
      amount: rec.amount != null ? String(Math.round(Number(rec.amount))) : '',
      billingSentDate: rec.billing_sent_date || '',
      paymentReceivedDate: rec.payment_received_date || '',
      notes: rec.notes || '',
    });
    // Unggah bukti di dialog mengisi tanggal kirim di server → ikut segarkan form,
    // kalau tidak "Simpan" akan mengira tanggal sengaja dikosongkan.
  }, [rec?.id, rec?.billing_sent_date, rec?.payment_received_date, open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rec) return null;
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const save = async (e) => {
    e.preventDefault();
    if (form.paymentReceivedDate && !form.billingSentDate) return toast.error('Isi tanggal kirim dulu sebelum tanggal lunas');
    setSaving(true);
    try {
      const res = await billingAPI.update(rec.id, {
        invoiceNumber: form.invoiceNumber.trim() || null,
        amount: form.amount === '' ? null : Number(form.amount),
        notes: form.notes.trim() || null,
        billingSentDate: form.billingSentDate || null,
        paymentReceivedDate: form.paymentReceivedDate || null,
        clearSent: !form.billingSentDate && !!rec.billing_sent_date,
        clearPaid: !form.paymentReceivedDate && !!rec.payment_received_date,
      });
      onSaved(res.billingRecord);
      toast.success('Billing disimpan');
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirm(`Hapus billing ${rec.client_name} periode ${MONTHS[rec.period_month - 1]} ${rec.period_year}?`)) return;
    try {
      await billingAPI.delete(rec.id);
      toast.success('Billing dihapus');
      onDeleted(rec.id);
    } catch (e) {
      toast.error(e.message || 'Gagal menghapus');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{rec.client_name}</DialogTitle>
          <DialogDescription>
            Periode {MONTHS[rec.period_month - 1]} {rec.period_year} · kirim paling lambat {fmtDay(rec.billing_due_date)} · bayar paling lambat {fmtDay(rec.payment_due_date)}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2">
          <div>
            <p className="text-sm font-semibold">PDF invoice</p>
            {rec.invoice_pdf_url
              ? <a className="text-sm font-semibold text-primary hover:underline" href={rec.invoice_pdf_url} target="_blank" rel="noopener noreferrer">Lihat PDF</a>
              : <p className="text-sm text-muted-foreground">Belum diunggah</p>}
            <div className="mt-2"><UploadButton rec={rec} fileType="invoice_pdf" variant="outline" onDone={onSaved}>{rec.invoice_pdf_url ? 'Ganti PDF' : 'Unggah PDF'}</UploadButton></div>
          </div>
          <div>
            <p className="text-sm font-semibold">Bukti kirim (screenshot email)</p>
            {rec.email_screenshot_url
              ? <a className="text-sm font-semibold text-primary hover:underline" href={rec.email_screenshot_url} target="_blank" rel="noopener noreferrer">Lihat bukti</a>
              : <p className="text-sm text-muted-foreground">Belum diunggah</p>}
            <div className="mt-2"><UploadButton rec={rec} fileType="email_screenshot" variant="outline" onDone={onSaved}>{rec.email_screenshot_url ? 'Ganti bukti' : 'Unggah bukti'}</UploadButton></div>
          </div>
        </div>

        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="bd-inv" className={label}>Nomor invoice</label>
              <input id="bd-inv" className={`${field} w-full`} value={form.invoiceNumber || ''} onChange={(e) => set({ invoiceNumber: e.target.value })} placeholder="INV-2026-10-001" />
            </div>
            <div>
              <label htmlFor="bd-amt" className={label}>Nominal (Rp)</label>
              <input id="bd-amt" className={`${field} w-full`} inputMode="numeric" value={form.amount || ''} onChange={(e) => set({ amount: e.target.value.replace(/\D/g, '') })} placeholder="0" />
              {form.amount && <p className="mt-1 text-xs text-muted-foreground">{rupiah(form.amount)}</p>}
            </div>
            <div>
              <label htmlFor="bd-sent" className={label}>Tanggal dikirim ke klien</label>
              <input id="bd-sent" type="date" className={`${field} w-full`} value={form.billingSentDate || ''} onChange={(e) => set({ billingSentDate: e.target.value })} />
            </div>
            <div>
              <label htmlFor="bd-paid" className={label}>Tanggal pembayaran diterima</label>
              <input id="bd-paid" type="date" className={`${field} w-full`} value={form.paymentReceivedDate || ''} onChange={(e) => set({ paymentReceivedDate: e.target.value })} />
            </div>
          </div>
          <div>
            <label htmlFor="bd-notes" className={label}>Catatan</label>
            <textarea id="bd-notes" rows={2} className={`${field} w-full py-2`} value={form.notes || ''} onChange={(e) => set({ notes: e.target.value })} />
          </div>
          <p className="text-xs text-muted-foreground">Kosongkan tanggal untuk membatalkan status terkirim atau lunas.</p>
          <div className="flex flex-wrap items-center gap-2 pt-2">
            {canDelete && <Button type="button" variant="outline" className="border-[#E9B8B0] text-[#7A1A10]" onClick={remove}>Hapus</Button>}
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
