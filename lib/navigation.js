// Satu sumber kebenaran untuk menu, URL, dan hak akses halaman.
// Dipakai oleh sidebar, routing URL di DashboardApp, dan penjaga akses.

import {
  Clock, Home, CheckSquare, ListChecks, CalendarClock, Mail, Receipt, Building2,
  BarChart3, Monitor, AlertTriangle, MessageSquare, Users, Settings,
} from 'lucide-react';

const SA = 'super_admin';
const OW = 'owner';
const PG = 'pengurus';
const SD = 'sdm';
const KR = 'karyawan';
const ALL = [SA, OW, PG, SD, KR];

export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  owner: 'Owner',
  pengurus: 'Pengurus',
  sdm: 'SDM',
  karyawan: 'Karyawan',
};

export const NAV_GROUPS = ['', 'Pekerjaan', 'Klien & Pajak', 'Tim', 'Lainnya'];

// slug '' = beranda. `label` boleh fungsi(role) bila namanya beda per peran.
export const PAGES = [
  { id: 'home', slug: '', group: '', roles: ALL,
    label: (r) => (r === KR ? 'Hari Ini' : 'Ringkasan'),
    icon: (r) => (r === KR ? Clock : Home) },

  // Detail pekerjaan: /pekerjaan/<id>; catatan pribadi (To-Do): /pekerjaan/catatan
  { id: 'jobdesk', slug: 'pekerjaan', group: 'Pekerjaan', roles: ALL,
    label: (r) => (r === KR ? 'Pekerjaan Saya' : 'Pekerjaan Tim'), icon: CheckSquare },
  { id: 'rekap-jobdesk', slug: 'rekap-hasil', group: 'Pekerjaan', roles: [SA, OW, PG],
    label: 'Rekap Hasil', icon: ListChecks },

  // Detail klien: /klien/<id>
  { id: 'klien', slug: 'klien', group: 'Klien & Pajak', roles: [SA, OW, PG, KR],
    label: (r) => (r === KR ? 'Klien Saya' : 'Klien'), icon: Building2 },
  { id: 'staff-output', slug: 'tenggat-pajak', group: 'Klien & Pajak', roles: [SA, OW, PG],
    label: 'Tenggat Pajak', icon: CalendarClock },
  { id: 'surat-djp', slug: 'surat-djp', group: 'Klien & Pajak', roles: [SA, OW, PG],
    label: 'Surat DJP', icon: Mail },
  { id: 'billing', slug: 'billing', group: 'Klien & Pajak', roles: [SA, OW, PG],
    label: 'Billing', icon: Receipt },

  { id: 'kpi', slug: 'kpi', group: 'Tim', roles: ALL,
    label: (r) => (r === KR ? 'KPI Saya' : 'KPI Tim'), icon: BarChart3 },
  { id: 'work-hours', slug: 'kehadiran', group: 'Tim', roles: [SA, OW, SD],
    label: 'Kehadiran', icon: Clock },
  { id: 'monitor', slug: 'monitor-layar', group: 'Tim', roles: [SA, OW],
    label: 'Monitor Layar', icon: Monitor },
  { id: 'employee-warnings', slug: 'surat-peringatan', group: 'Tim', roles: [SA, OW, SD],
    label: 'Surat Peringatan', icon: AlertTriangle },

  { id: 'chat', slug: 'pesan', group: 'Lainnya', roles: ALL,
    label: 'Pesan', icon: MessageSquare },
  { id: 'pengguna', slug: 'pengguna', group: 'Lainnya', roles: [SA, OW, PG, SD],
    label: (r) => (r === SD ? 'Divisi' : 'Pengguna & Divisi'), icon: Users },

  // Tidak tampil di menu utama — dibuka dari kartu pengguna di bawah sidebar
  { id: 'settings', slug: 'pengaturan', group: null, roles: ALL,
    label: 'Pengaturan', icon: Settings },
];

// Id lama (dari menu sebelumnya / notifikasi lama) → halaman baru + sub-bagian
const LEGACY = {
  todo: ['jobdesk', 'catatan'],
  sp2dk: ['surat-djp', 'sp2dk'],
  'warning-letters': ['surat-djp', 'teguran'],
  users: ['pengguna', 'pengguna'],
  divisions: ['pengguna', 'divisi'],
};

const resolve = (v, role) => (typeof v === 'function' ? v(role) : v);

export function pageLabel(page, role) {
  return resolve(page.label, role);
}

export function pageIcon(page, role) {
  return resolve(page.icon, role);
}

export function canAccess(page, role) {
  return !!page && page.roles.includes(role);
}

export function findPage(id) {
  const legacy = LEGACY[id];
  return PAGES.find((p) => p.id === (legacy ? legacy[0] : id)) || null;
}

/** Menu sidebar per peran: [{ group, items: [page] }] */
export function navFor(role) {
  return NAV_GROUPS.map((group) => ({
    group,
    items: PAGES.filter((p) => p.group === group && canAccess(p, role)),
  })).filter((g) => g.items.length > 0);
}

/** '/surat-djp/teguran' → { page, sub: 'teguran' } */
// URL lama yang dipindah: /catatan → /pekerjaan/catatan
const SLUG_ALIASES = { catatan: ['pekerjaan', 'catatan'] };

export function parsePath(pathname) {
  let parts = (pathname || '/').split('/').filter(Boolean);
  if (SLUG_ALIASES[parts[0]]) parts = [...SLUG_ALIASES[parts[0]], ...parts.slice(1)];
  const slug = parts[0] || '';
  const page = PAGES.find((p) => p.slug === slug) || null;
  return { page, sub: parts[1] || null };
}

/** id halaman (+ sub opsional) → path URL */
export function pathFor(id, sub) {
  const legacy = LEGACY[id];
  const page = findPage(id);
  if (!page) return '/';
  const subPart = sub || (legacy ? legacy[1] : null);
  const base = `/${page.slug}`;
  return subPart ? `${base === '/' ? '' : base}/${subPart}` : base;
}
