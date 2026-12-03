// Konstanta & format bersama halaman Aktivitas PC.

export const CATS = {
  work: { label: 'Kerja', color: '#0F766E', chip: 'bg-[#DDEFE9] text-[#0B4F4A]' },
  fun: { label: 'Hiburan', color: '#E07B24', chip: 'bg-[#FCE3CC] text-[#8A3B00]' },
  neutral: { label: 'Netral', color: '#9AA0A8', chip: 'bg-secondary text-[#3A3F46]' },
  idle: { label: 'Idle', color: '#D6D3CB', chip: 'bg-secondary text-[#3A3F46]' },
  locked: { label: 'Layar terkunci', color: '#3A3F46', chip: 'bg-[#3A3F46] text-white' },
  sleep: { label: 'PC tidur', color: '#1A1D21', chip: 'bg-[#1A1D21] text-white' },
};

/** detik → "2 j 05 m" / "41 m" / "30 dtk" */
export function dur(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  if (s < 60) return s === 0 ? '0 m' : `${s} dtk`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} m`;
  return `${Math.floor(m / 60)} j ${String(m % 60).padStart(2, '0')} m`;
}

export const hm = (ms) => (ms ? new Date(ms).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) : '—');

export const todayWib = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export const shiftDate = (key, n) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const longDate = (key) => new Date(`${key}T00:00:00Z`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Versi agent yang sudah mencatat layar terkunci & PC tidur */
export const AGENT_AWAY_VERSION = '1.7.0';
export function agentSupportsAway(v) {
  if (!v) return false;
  const [a, b] = v.split('.').map(Number);
  const [x, y] = AGENT_AWAY_VERSION.split('.').map(Number);
  return a > x || (a === x && b >= y);
}

export const field = 'min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
