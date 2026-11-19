// SATU-SATUNYA aturan tenggat jenis tugas pajak di aplikasi ini.
// Dipakai untuk: status terlambat hasil kerja (→ potongan KPI), pengingat
// otomatis (lib/scheduler.js), beranda (lib/dashboard.js), dan tampilan.
//
// Keputusan kantor (Nov 2026): ikut jatuh tempo DJP.
//   PPh 21 / Unifikasi / 25 / Badan / 0,5%  → tanggal 20 bulan berikutnya
//   PPN                                      → tanggal 28 bulan berikutnya + 7 hari
//   Billing ke Klien                         → tanggal 13 bulan berikutnya
//   Rekap Laporan                            → tenggat khusus jobdesk; bila kosong tgl 5 bulan berikutnya
//   Laporan Tahunan                          → 30 April tahun berikutnya
//
// Sebelumnya ada 3 aturan berbeda (tgl 5 / tgl 20 / campuran) sehingga hasil
// kerja yang sama bisa dinilai terlambat atau tidak tergantung cara mengirimnya.
//
// File ini CommonJS supaya bisa di-require server.js/scheduler dan di-import
// oleh kode Next.js (route API & komponen).

const TASK_TYPE_LABELS = {
  pph_21: 'PPh 21',
  pph_unifikasi: 'PPh Unifikasi',
  pph_25: 'PPh 25 Angsuran',
  ppn: 'PPN',
  pph_badan: 'PPh Badan',
  pph_05: 'PPh 0,5%',
  rekap_laporan: 'Rekap Laporan',
  laporan_tahunan: 'Laporan Tahunan',
  billing_klien: 'Billing ke Klien',
};

/**
 * @param {string} taskType
 * @param {number} periodMonth 1-12
 * @param {number} periodYear
 * @param {string|Date|null} [rekapDeadline] tenggat khusus Rekap Laporan
 * @returns {Date|null} tanggal tenggat (jam 00:00 waktu lokal)
 */
function taskDeadline(taskType, periodMonth, periodYear, rekapDeadline = null) {
  const m = Number(periodMonth);
  const y = Number(periodYear);
  if (!m || !y) return null;

  let nextMonth = m + 1;
  let nextYear = y;
  if (nextMonth > 12) { nextMonth = 1; nextYear += 1; }

  switch (taskType) {
    case 'ppn': {
      const d = new Date(nextYear, nextMonth - 1, 28);
      d.setDate(d.getDate() + 7);
      return d;
    }
    case 'billing_klien':
      return new Date(nextYear, nextMonth - 1, 13);
    case 'rekap_laporan':
      if (rekapDeadline) {
        const d = new Date(rekapDeadline);
        if (!Number.isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
      }
      return new Date(nextYear, nextMonth - 1, 5);
    case 'laporan_tahunan':
      return new Date(y + 1, 3, 30);
    default:
      // pph_21, pph_unifikasi, pph_25, pph_badan, pph_05, dan jenis lain
      return new Date(nextYear, nextMonth - 1, 20);
  }
}

/** Terlambat bila dikirim setelah akhir hari tenggat. */
function lateness(submittedAt, deadline) {
  if (!deadline) return { isLate: false, lateDays: 0 };
  const end = new Date(deadline);
  end.setHours(23, 59, 59, 999);
  const at = new Date(submittedAt);
  if (at <= end) return { isLate: false, lateDays: 0 };
  return { isLate: true, lateDays: Math.ceil((at.getTime() - end.getTime()) / 86400000) };
}

function taskLabel(taskType) {
  return TASK_TYPE_LABELS[taskType] || taskType;
}

module.exports = { TASK_TYPE_LABELS, taskDeadline, lateness, taskLabel };
