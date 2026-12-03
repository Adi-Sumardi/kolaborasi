'use client';

import { useEffect, useState } from 'react';
import { workAPI } from '@/lib/api';

/** Hari ini (zona waktu perangkat) sebagai YYYY-MM-DD */
export const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** 'YYYY-MM-DD' + n hari → 'YYYY-MM-DD' (dihitung di UTC agar tidak bergeser) */
export const addDays = (key, n) => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export const rupiah = (v) => `Rp ${Number(v || 0).toLocaleString('id-ID')}`;

/** Pekerjaan sebuah klien (untuk dikaitkan ke surat). null = sedang memuat. */
export function useClientJobs(clientId) {
  const [jobs, setJobs] = useState([]);
  useEffect(() => {
    if (!clientId) { setJobs([]); return; }
    let alive = true;
    setJobs(null);
    workAPI.list({ clientId, status: 'all' })
      .then((r) => alive && setJobs(r.items || []))
      .catch(() => alive && setJobs([]));
    return () => { alive = false; };
  }, [clientId]);
  return jobs;
}

export const jobOptionLabel = (j) => {
  const who = (j.assignees || []).map((a) => a.name).join(', ');
  return `${j.title}${who ? ` · ${who}` : ''}`;
};
