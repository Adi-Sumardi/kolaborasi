// Konstanta & helper bersama halaman Pekerjaan.
import { TASK_TYPE_LABELS, taskDeadline } from '@/lib/task-deadline-rule';

export const TASK_OPTIONS = [
  { id: 'pph_21', hint: 'PPh Pasal 21 karyawan' },
  { id: 'pph_unifikasi', hint: 'PPh 15, 22, 23, 26, 4(2)' },
  { id: 'pph_25', hint: 'Angsuran PPh 25' },
  { id: 'ppn', hint: 'Khusus klien PKP' },
  { id: 'pph_05', hint: 'PPh Final 0,5% UMKM' },
  { id: 'pph_badan', hint: 'PPh Badan' },
  { id: 'billing_klien', hint: 'Kirim invoice ke klien' },
  { id: 'rekap_laporan', hint: 'Tenggat ditentukan sendiri' },
  { id: 'laporan_tahunan', hint: 'SPT Tahunan, 30 April' },
].map((t) => ({ ...t, label: TASK_TYPE_LABELS[t.id] }));

/** Jenis tugas bawaan sesuai profil klien (bisa diubah sebelum disimpan). */
export function defaultTaskTypes(client) {
  const base = ['pph_21', 'pph_unifikasi', 'billing_klien'];
  if (client?.isUmkm) base.push('pph_05'); else base.push('pph_25');
  if (client?.isPkp) base.push('ppn');
  return base;
}

export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** 12 periode terakhir (termasuk bulan ini), terbaru dulu */
export function recentPeriods(n = 12) {
  const out = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ month: x.getMonth() + 1, year: x.getFullYear(), label: `${MONTHS[x.getMonth()]} ${x.getFullYear()}` });
  }
  return out;
}

export const periodLabel = (m, y) => (m && y ? `${MONTHS[m - 1]} ${y}` : 'Tanpa periode');

/** Tenggat (YYYY-MM-DD) sebuah jenis tugas untuk ditampilkan di form */
export function taskDue(type, month, year, rekap) {
  const d = taskDeadline(type, month, year, rekap);
  if (!d) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s || '');

export const ADMIN_ROLES = ['super_admin', 'owner', 'pengurus'];
