'use client';

import { useEffect, useState } from 'react';
import { dashboardAPI, kpiV2API } from '@/lib/api';
import {
  Card, CardHead, Chip, Empty, NavLink, Row, Skeleton, STATUS,
  deadlineTone, fmtDay, greeting, relDays, todayLong, MONTHS_LONG,
} from './parts';

const GRADE_TEXT = { A: 'Sangat baik', B: 'Baik', C: 'Cukup', D: 'Kurang', E: 'Sangat kurang' };

// Beranda karyawan: apa yang harus dikerjakan hari ini, KPI, dan tenggat pajak.
export default function KaryawanHome({ user, onNavigate }) {
  const [data, setData] = useState(null);
  const [kpi, setKpi] = useState(undefined); // undefined = memuat, null = tidak ada
  const [error, setError] = useState(null);

  useEffect(() => {
    dashboardAPI.get().then(setData).catch((e) => setError(e.message));
    const now = new Date();
    kpiV2API.getData({ month: now.getMonth() + 1, year: now.getFullYear(), userId: user.id })
      .then((r) => setKpi((r.kpiData || [])[0] || null))
      .catch(() => setKpi(null));
  }, [user.id]);

  const firstName = (user.name || '').split(' ')[0];
  const month = MONTHS_LONG[new Date().getMonth()];

  return (
    <div className="mx-auto max-w-6xl">
      <p className="text-sm text-muted-foreground">{todayLong()}</p>
      <h2 className="mt-1 font-display text-[28px] font-bold leading-tight sm:text-[32px]">
        {greeting()}, {firstName}
      </h2>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-[#E9B8B0] bg-[#FDF0EE] p-3 text-sm text-[#7A1A10]">
          Ringkasan gagal dimuat: {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-5">
        {/* Yang perlu dikerjakan */}
        <Card className="min-w-0 flex-[2_1_420px]">
          <CardHead
            title="Yang perlu dikerjakan"
            action={
              <NavLink to="jobdesk" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">
                Semua pekerjaan{data ? ` (${data.jobs.open})` : ''} →
              </NavLink>
            }
            hint="Diurutkan menurut tenggat. Buka untuk mengirim hasil kerja."
          />
          {!data ? (
            <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : data.jobs.list.length === 0 ? (
            <Empty>Semua pekerjaan Anda sudah selesai.</Empty>
          ) : (
            <div className="mt-2">
              {data.jobs.overdue > 0 && (
                <p className="mb-2 rounded-lg bg-[#FDF0EE] px-3 py-2 text-sm text-[#7A1A10]">
                  {data.jobs.overdue} pekerjaan sudah lewat tenggat. Selesaikan atau tanyakan ke atasan bila sudah tidak relevan.
                </p>
              )}
              {data.jobs.list.map((j) => (
                <NavLink key={j.id} to="jobdesk" sub={j.id} onNavigate={onNavigate} className="block rounded-lg hover:bg-[#FBFAF7]">
                  <Row>
                    <Chip tone={STATUS[j.status]?.tone}>{STATUS[j.status]?.label || j.status}</Chip>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{j.title}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{j.client || 'Tanpa klien'}</p>
                    </div>
                    <Chip tone={deadlineTone(j.daysLeft)}>
                      {j.daysLeft != null && j.daysLeft > 1 ? fmtDay(j.deadline) : relDays(j.daysLeft)}
                    </Chip>
                  </Row>
                </NavLink>
              ))}
            </div>
          )}
          <NavLink
            to="todo"
            onNavigate={onNavigate}
            className="mt-3 flex min-h-[44px] items-center justify-center rounded-[10px] bg-secondary text-[15px] font-semibold hover:bg-[#E6E3DB]"
          >
            + Catatan pribadi
          </NavLink>
        </Card>

        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-5">
          {/* KPI */}
          <NavLink to="kpi" onNavigate={onNavigate} className="block rounded-[14px] border border-border bg-card p-6 text-foreground hover:shadow-md">
            <h2 className="text-lg font-semibold">KPI {month}</h2>
            {kpi === undefined ? (
              <Skeleton className="mt-3 h-16" />
            ) : !kpi || !kpi.totalJobdesks ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Belum ada pekerjaan selesai bulan ini, jadi KPI belum dihitung.
              </p>
            ) : (
              <>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-display text-[44px] font-bold leading-none">{kpi.overallKpi}</span>
                  <span className="text-[15px] text-muted-foreground">/ 100 · Grade {kpi.grade} · {GRADE_TEXT[kpi.grade] || ''}</span>
                </div>
                <div className="mt-3 h-2 rounded-full bg-secondary" aria-hidden="true">
                  <div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, kpi.overallKpi))}%` }} />
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#4A4F57]">
                  Dari {kpi.totalJobdesks} pekerjaan selesai
                  {kpi.totalLateJobs > 0 ? `; ${kpi.totalLateJobs} terlambat dan memotong poin` : ', semuanya tepat waktu'}.
                  {' '}Lihat rinciannya →
                </p>
              </>
            )}
          </NavLink>

          {/* Tenggat pajak */}
          <Card>
            <CardHead title="Tenggat pajak terdekat" />
            {!data ? (
              <Skeleton className="mt-3 h-20" />
            ) : data.taxDeadlines.length === 0 ? (
              <Empty>Tidak ada tenggat pajak dalam 5 minggu ke depan untuk pekerjaan Anda.</Empty>
            ) : (
              <div className="mt-1">
                {data.taxDeadlines.map((t) => (
                  <Row key={`${t.date}-${t.label}`}>
                    <span className="w-14 font-display text-[15px] font-semibold">{fmtDay(t.date)}</span>
                    <span className="flex-1 text-sm">{t.label} · {t.total - t.done} belum</span>
                    {t.daysLeft <= 3 && <Chip tone="warn">{relDays(t.daysLeft)}</Chip>}
                  </Row>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
