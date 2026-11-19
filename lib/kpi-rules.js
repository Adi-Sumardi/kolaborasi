// Aturan KPI untuk TAMPILAN — harus sama dengan perhitungan di
// handleGetKpiV2 (app/api/[[...path]]/route.js). Sebelumnya halaman KPI
// menjelaskan rumus yang berbeda dari perhitungan sebenarnya ("Hasil Kinerja
// 50% + Efektivitas Waktu 50%", "Pajak 50% / Pembukuan 50%") dan memakai tiga
// rentang grade yang saling bertentangan.

/** Rentang grade (sama dengan server: A ≥ 90, B ≥ 80, C ≥ 70, D ≥ 60, E < 60). */
export const GRADES = [
  { grade: 'A', min: 90, label: 'Sangat Baik', range: '90–100' },
  { grade: 'B', min: 80, label: 'Baik', range: '80–89' },
  { grade: 'C', min: 70, label: 'Cukup', range: '70–79' },
  { grade: 'D', min: 60, label: 'Kurang', range: '60–69' },
  { grade: 'E', min: 0, label: 'Sangat Kurang', range: '< 60' },
];

/** Server menandai "Kandidat SP" bila KPI di bawah angka ini. */
export const SP_THRESHOLD = 60;
/** Di bawah angka ini karyawan perlu dipantau / dibina (grade D ke bawah). */
export const WATCH_THRESHOLD = 70;

/** Komponen perhitungan poin per pekerjaan (nilai yang dipakai server). */
export const POINT_RULES = [
  { key: 'base', text: 'Setiap pekerjaan yang selesai dimulai dari 100 poin.' },
  { key: 'late', text: 'Pekerjaan selesai melewati tenggatnya: −5 poin.' },
  { key: 'task', text: 'Tiap jenis pajak yang hasilnya dikirim terlambat: −5 poin (Laporan Tahunan −20).' },
  { key: 'letters', text: 'Surat Teguran DJP: −5 poin per surat. SP2DK karena kesalahan staf: sesuai poin yang dikonfirmasi admin (bawaan −5).' },
  { key: 'adjust', text: 'Revisi poin oleh admin (wajib disertai alasan).' },
  { key: 'clamp', text: 'Poin tiap pekerjaan dibatasi 0–100.' },
];

export const gradeInfo = (g) => GRADES.find((x) => x.grade === g) || null;

/** Jumlahkan komponen poin dari kpi.jobdeskPoints untuk ditampilkan apa adanya. */
export function kpiBreakdown(kpi) {
  const pts = kpi?.jobdeskPoints || [];
  const sum = (k) => pts.reduce((s, p) => s + (Number(p[k]) || 0), 0);
  return {
    jobs: pts.length,
    base: sum('basePoint'),
    late: sum('lateDeduction'),
    task: sum('taskTypeDeduction'),
    letters: sum('warningDeduction') + sum('sp2dkDeduction'),
    adjust: sum('adminAdjustment'),
    total: sum('finalPoint'),
    lateJobs: pts.filter((p) => p.isLate).length,
  };
}
