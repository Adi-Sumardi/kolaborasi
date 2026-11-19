'use client';

// Komponen kecil bersama untuk beranda per peran (desain canvas tahap 2).

import { pathFor } from '@/lib/navigation';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const MONTHS_LONG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** '2026-11-20' → '20 Nov' */
export function fmtDay(key) {
  if (!key) return '—';
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** sisa hari → teks pendek */
export function relDays(days) {
  if (days == null) return 'tanpa tenggat';
  if (days < 0) return `lewat ${-days} hari`;
  if (days === 0) return 'hari ini';
  if (days === 1) return 'besok';
  return `${days} hari lagi`;
}

export function fmtMinutes(min) {
  const m = Math.max(0, Math.round(min || 0));
  return `${Math.floor(m / 60)} j ${String(m % 60).padStart(2, '0')} m`;
}

export const fmtClock = (d) => (d ? new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '—');

const TONES = {
  danger: 'bg-[#F6D4CF] text-[#7A1A10]',
  warn: 'bg-[#FCE7C8] text-[#7A4100]',
  info: 'bg-[#DCEBFA] text-[#1E4E8C]',
  ok: 'bg-[#DDEFE9] text-[#0B4F4A]',
  muted: 'bg-secondary text-[#3A3F46]',
};

export function Chip({ tone = 'muted', children }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function deadlineTone(days) {
  if (days == null) return 'muted';
  if (days <= 0) return 'danger';
  if (days <= 3) return 'warn';
  return 'muted';
}

export const STATUS = {
  pending: { label: 'Belum mulai', tone: 'muted' },
  in_progress: { label: 'Dikerjakan', tone: 'info' },
  completed: { label: 'Selesai', tone: 'ok' },
};

/** Link internal yang ditangani navigasi client-side (tetap <a href> sungguhan) */
export function NavLink({ to, sub, onNavigate, className = '', children, ...rest }) {
  return (
    <a
      href={pathFor(to, sub)}
      onClick={(e) => {
        if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        onNavigate(to, sub);
      }}
      className={className}
      {...rest}
    >
      {children}
    </a>
  );
}

export function Card({ className = '', children, ...rest }) {
  return (
    <section className={`rounded-[14px] border border-border bg-card p-6 ${className}`} {...rest}>
      {children}
    </section>
  );
}

export function CardHead({ title, action, hint }) {
  return (
    <div className="mb-1">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Kartu angka yang bisa diklik menuju halaman terkait */
export function StatCard({ label, value, hint, tone, to, sub, onNavigate }) {
  const border = tone === 'danger' ? 'border-[#E9B8B0]' : tone === 'warn' ? 'border-[#F0D3A8]' : 'border-border';
  const labelColor = tone === 'danger' ? 'text-[#7A1A10]' : tone === 'warn' ? 'text-[#7A4100]' : 'text-muted-foreground';
  const body = (
    <>
      <p className={`text-sm font-semibold ${labelColor}`}>{label}</p>
      <p className="mt-1.5 font-display text-[32px] font-bold leading-tight">{value}</p>
      {hint && <p className="mt-1 text-[13px] text-muted-foreground">{hint}{to ? ' →' : ''}</p>}
    </>
  );
  const cls = `block rounded-[14px] border ${border} bg-card p-5 text-foreground`;
  return to ? (
    <NavLink to={to} sub={sub} onNavigate={onNavigate} className={`${cls} transition-shadow hover:shadow-md`}>{body}</NavLink>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function Row({ children, className = '' }) {
  return <div className={`flex items-center gap-3 border-t border-[#EFEDE7] py-3 first:border-t-0 ${className}`}>{children}</div>;
}

export function Empty({ children }) {
  return <p className="py-3 text-sm text-muted-foreground">{children}</p>;
}

export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-[14px] bg-secondary ${className}`} />;
}

export function greeting() {
  const h = new Date().getHours();
  if (h >= 4 && h < 11) return 'Selamat pagi';
  if (h >= 11 && h < 15) return 'Selamat siang';
  if (h >= 15 && h < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export const todayLong = () => new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
