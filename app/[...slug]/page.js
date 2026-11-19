// Semua path halaman aplikasi (/pekerjaan, /surat-djp/teguran, ...) dirender
// oleh aplikasi yang sama dengan beranda. DashboardApp membaca URL dan
// menentukan halaman (lihat lib/navigation.js). Route yang lebih spesifik
// (/api/*, /dashboard, file di public/) tetap didahulukan oleh Next.js.
export { default } from '../page';
