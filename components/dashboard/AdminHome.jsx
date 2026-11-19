'use client';

import { useEffect, useMemo, useState } from 'react';
import { dashboardAPI, kpiV2API } from '@/lib/api';
import { ROLE_LABELS } from '@/lib/navigation';
import { SP_THRESHOLD, WATCH_THRESHOLD } from '@/lib/kpi-rules';
import {
  Card, CardHead, Chip, Empty, NavLink, Row, Skeleton, StatCard,
  deadlineTone, fmtClock, fmtDay, fmtMinutes, relDays, todayLong, MONTHS_LONG,
} from './parts';

const TITLES = {
  sdm: 'Ringkasan orang',
  pengurus: 'Ringkasan klien & pajak',
  owner: 'Ringkasan kantor',
  super_admin: 'Ringkasan kantor & sistem',
};

const STATE = {
  working: { label: 'Bekerja', dot: 'bg-[#12805C]' },
  done: { label: 'Sudah pulang', dot: 'bg-[#1E4E8C]' },
  absent: { label: 'Belum clock-in', dot: 'bg-[#9AA0A8]' },
};

const gradeTone = (g) => (g === 'A' || g === 'B' ? 'ok' : g === 'C' ? 'info' : g ? 'warn' : 'muted');

// Beranda untuk SDM, Pengurus, Owner, Super Admin — isi disesuaikan peran.
export default function AdminHome({ user, onNavigate }) {
  const role = user.role;
  const [data, setData] = useState(null);
  const [kpi, setKpi] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    dashboardAPI.get().then(setData).catch((e) => setError(e.message));
    const now = new Date();
    kpiV2API.getData({ month: now.getMonth() + 1, year: now.getFullYear() })
      .then((r) => setKpi(r.kpiData || []))
      .catch(() => setKpi([]));
  }, []);

  const kpiByUser = useMemo(() => new Map((kpi || []).map((k) => [k.userId, k])), [kpi]);
  const lowKpi = useMemo(
    () => (kpi || []).filter((k) => k.totalJobdesks > 0 && k.overallKpi < WATCH_THRESHOLD).sort((a, b) => a.overallKpi - b.overallKpi),
    [kpi]
  );

  const nav = { onNavigate };
  const isSdm = role === 'sdm';
  const isPengurus = role === 'pengurus';
  const isSuper = role === 'super_admin';
  const seesClients = !isSdm;
  const month = MONTHS_LONG[new Date().getMonth()];

  const due7 = data?.taxDeadlines
    ? data.taxDeadlines.filter((t) => t.daysLeft <= 7).reduce((n, t) => n + (t.total - t.done), 0)
    : 0;

  return (
    <div className="mx-auto max-w-7xl">
      <p className="text-sm text-muted-foreground">{todayLong()}</p>
      <h2 className="mt-1 font-display text-[28px] font-bold leading-tight sm:text-[32px]">{TITLES[role] || 'Ringkasan'}</h2>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-[#E9B8B0] bg-[#FDF0EE] p-3 text-sm text-[#7A1A10]">
          Ringkasan gagal dimuat: {error}
        </p>
      )}

      {/* Kartu "perlu perhatian" */}
      {!data ? (
        <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[120px]" />)}
        </div>
      ) : (
        <section aria-label="Perlu perhatian" className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
          {isSdm ? (
            <>
              <StatCard {...nav} to="work-hours" label="Hadir hari ini" value={`${data.attendance.present} / ${data.attendance.total}`}
                hint={`${data.attendance.total - data.attendance.present} belum clock-in`} />
              <StatCard label="Rata-rata jam kerja" value={fmtMinutes(data.attendance.weekAvgMinutes)} hint="per orang per hari, minggu ini" />
              <StatCard {...nav} to="kpi" tone={lowKpi.length ? 'danger' : undefined} label="KPI di bawah 70"
                value={kpi ? `${lowKpi.length} orang` : '…'} hint={`bulan ${month}`} />
              <StatCard {...nav} to="pengguna" sub="divisi" tone={data.noDivision ? 'warn' : undefined}
                label="Belum punya divisi" value={`${data.noDivision} orang`} hint="atur sekarang" />
            </>
          ) : (
            <>
              <StatCard {...nav} to="jobdesk" tone={data.jobs.overdue ? 'danger' : undefined} label="Pekerjaan terlambat"
                value={data.jobs.overdue} hint={`dari ${data.jobs.overduePeople} orang`} />
              <StatCard {...nav} to="staff-output" tone={due7 ? 'warn' : undefined} label="Tenggat pajak ≤ 7 hari"
                value={`${due7} belum`} hint="jenis tugas belum selesai" />
              <StatCard {...nav} to="surat-djp" label="SP2DK aktif" value={data.sp2dk.length}
                hint={data.sp2dk[0]?.daysLeft != null ? `terdekat ${relDays(data.sp2dk[0].daysLeft)}` : 'belum ditanggapi'} />
              <StatCard {...nav} to="billing"
                tone={data.billing.notSent ? 'warn' : undefined}
                label={isPengurus ? 'Invoice belum dikirim' : `Billing ${MONTHS_LONG[data.billing.periodMonth - 1]} lunas`}
                value={isPengurus ? data.billing.notSent : `${data.billing.paid} / ${data.billing.total}`}
                hint={data.billing.total ? `batas kirim ${fmtDay(data.billing.sendDeadline)}` : 'belum ada invoice dibuat'} />
              {!isPengurus && (
                <StatCard {...nav} to="work-hours" label="Hadir hari ini" value={`${data.attendance.present} / ${data.attendance.total}`}
                  hint={`${data.attendance.total - data.attendance.present} belum clock-in`} />
              )}
            </>
          )}
        </section>
      )}

      {isSuper && data?.security && <SecurityPanel security={data.security} onNavigate={onNavigate} />}

      <div className="mt-5 flex flex-wrap items-start gap-5">
        {/* Kiri: tabel tim / tenggat */}
        <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-5">
          {isPengurus ? (
            <TaxDeadlines data={data} onNavigate={onNavigate} />
          ) : (
            <TeamTable data={data} kpiByUser={kpiByUser} attendanceMode={isSdm} onNavigate={onNavigate} />
          )}
          {seesClients && !isPengurus && <TaxDeadlines data={data} onNavigate={onNavigate} />}
        </div>

        {/* Kanan: tindak lanjut */}
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          {isSdm ? (
            <FollowUp lowKpi={lowKpi} kpiLoaded={!!kpi} warnings={data?.activeWarnings} onNavigate={onNavigate} />
          ) : (
            <>
              <Sp2dkList data={data} onNavigate={onNavigate} />
              <RecentSubmissions data={data} onNavigate={onNavigate} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function TeamTable({ data, kpiByUser, attendanceMode, onNavigate }) {
  return (
    <Card className="p-0">
      <div className="flex flex-wrap items-baseline justify-between gap-3 px-6 pb-3 pt-5">
        <h2 className="text-lg font-semibold">{attendanceMode ? 'Kehadiran hari ini' : 'Tim sekarang'}</h2>
        <NavLink to="work-hours" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">
          Riwayat kehadiran →
        </NavLink>
      </div>
      {!data ? (
        <div className="space-y-2 px-6 pb-6">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : data.team.length === 0 ? (
        <div className="px-6 pb-4"><Empty>Belum ada karyawan aktif.</Empty></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="px-4 py-2.5 sm:px-6">Nama</th>
                <th scope="col" className="px-3 py-2.5">Status</th>
                {attendanceMode ? (
                  <>
                    <th scope="col" className="px-3 py-2.5">Masuk</th>
                    <th scope="col" className="px-3 py-2.5">Durasi</th>
                  </>
                ) : (
                  <th scope="col" className="px-3 py-2.5">Sedang mengerjakan</th>
                )}
                <th scope="col" className="px-3 py-2.5">Pekerjaan</th>
                <th scope="col" className="px-3 py-2.5 pr-6">KPI</th>
              </tr>
            </thead>
            <tbody>
              {data.team.map((t) => {
                const k = kpiByUser.get(t.id);
                const st = STATE[t.state];
                return (
                  <tr key={t.id} className={`border-b border-[#EFEDE7] ${t.overdue ? 'bg-[#FDF6F4]' : ''}`}>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold sm:px-6">
                      {t.name}
                      {t.role === 'sdm' && <span className="ml-1 text-xs font-normal text-muted-foreground">SDM</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <span className={`mr-2 inline-block h-2 w-2 rounded-full ${st.dot}`} aria-hidden="true" />
                      {st.label}
                      {t.state !== 'absent' && !attendanceMode && <span className="text-muted-foreground"> · {fmtMinutes(t.minutes)}</span>}
                    </td>
                    {attendanceMode ? (
                      <>
                        <td className="whitespace-nowrap px-3 py-3">{fmtClock(t.firstIn)}</td>
                        <td className="whitespace-nowrap px-3 py-3">{t.state === 'absent' ? '—' : fmtMinutes(t.minutes)}</td>
                      </>
                    ) : (
                      <td className="max-w-[280px] truncate px-3 py-3" title={t.current ? `${t.current.title} — ${t.current.client || ''}` : ''}>
                        {t.current ? t.current.title : <span className="text-muted-foreground">—</span>}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-3 py-3">
                      {t.overdue > 0 && <span className="mr-1.5"><Chip tone="danger">{t.overdue} terlambat</Chip></span>}
                      {t.open} berjalan
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 pr-6">
                      {k && k.totalJobdesks > 0 ? <>{k.overallKpi} <Chip tone={gradeTone(k.grade)}>{k.grade}</Chip></> : <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function TaxDeadlines({ data, onNavigate }) {
  return (
    <Card>
      <CardHead
        title="Tenggat pajak terdekat"
        action={<NavLink to="staff-output" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">Lihat semua →</NavLink>}
        hint="Progres = jenis tugas yang sudah ada hasil kerjanya."
      />
      {!data ? (
        <Skeleton className="mt-3 h-32" />
      ) : data.taxDeadlines.length === 0 ? (
        <Empty>Tidak ada tenggat pajak dalam 5 minggu ke depan. Pekerjaan bulan ini mungkin belum dibagikan.</Empty>
      ) : (
        <div className="mt-2">
          {data.taxDeadlines.map((t) => {
            const pct = t.total ? Math.round((t.done / t.total) * 100) : 0;
            return (
              <div key={`${t.date}-${t.label}`} className="grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-4 border-t border-[#EFEDE7] py-4 first:border-t-0">
                <div>
                  <p className="font-display text-xl font-bold leading-none">{fmtDay(t.date)}</p>
                  <p className={`mt-1 text-xs ${t.daysLeft <= 1 ? 'font-semibold text-[#7A1A10]' : 'text-muted-foreground'}`}>{relDays(t.daysLeft)}</p>
                </div>
                <div>
                  <p className="mb-2 text-[15px] font-medium">{t.label}</p>
                  <div className="h-2 rounded-full bg-secondary" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${t.label} ${pct}% selesai`}>
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <p className="text-right text-sm">
                  {t.done} / {t.total}
                  {t.total - t.done > 0 && <><br /><span className="text-muted-foreground">{t.total - t.done} belum</span></>}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function Sp2dkList({ data, onNavigate }) {
  return (
    <Card>
      <CardHead
        title="SP2DK aktif"
        action={<NavLink to="surat-djp" sub="sp2dk" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">Semua →</NavLink>}
      />
      {!data ? <Skeleton className="mt-3 h-20" /> : data.sp2dk.length === 0 ? (
        <Empty>Tidak ada SP2DK yang menunggu tanggapan.</Empty>
      ) : data.sp2dk.map((s) => (
        <NavLink key={s.id} to="surat-djp" sub="sp2dk" onNavigate={onNavigate} className="block text-foreground">
          <Row>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-medium">{s.client || 'Tanpa klien'}</p>
              <p className="truncate text-[13px] text-muted-foreground">
                {s.handler ? `PIC ${s.handler}` : 'Belum ada PIC'}{s.hasJob ? '' : ' · belum ada pekerjaan terkait'}
              </p>
            </div>
            <Chip tone={deadlineTone(s.daysLeft)}>{relDays(s.daysLeft)}</Chip>
          </Row>
        </NavLink>
      ))}
    </Card>
  );
}

function RecentSubmissions({ data, onNavigate }) {
  return (
    <Card>
      <CardHead
        title="Hasil kerja terbaru"
        action={<NavLink to="rekap-jobdesk" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">Rekap →</NavLink>}
      />
      {!data ? <Skeleton className="mt-3 h-20" /> : data.recentSubmissions.length === 0 ? (
        <Empty>Belum ada hasil kerja yang dikirim.</Empty>
      ) : data.recentSubmissions.map((s) => (
        <Row key={s.id}>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-medium">{s.title}</p>
            <p className="truncate text-[13px] text-muted-foreground">
              {s.submitter || '—'} · {s.client || 'Tanpa klien'} · {new Date(s.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
            </p>
          </div>
          <Chip tone="ok">{s.type === 'link' ? 'Link' : s.type === 'file' ? 'File' : 'Catatan'}</Chip>
        </Row>
      ))}
    </Card>
  );
}

function FollowUp({ lowKpi, kpiLoaded, warnings, onNavigate }) {
  return (
    <Card>
      <CardHead title="Perlu ditindaklanjuti" />
      {!kpiLoaded ? <Skeleton className="mt-3 h-24" /> : lowKpi.length === 0 ? (
        <Empty>Tidak ada karyawan dengan KPI di bawah 70 bulan ini.</Empty>
      ) : lowKpi.slice(0, 4).map((k) => (
        <div key={k.userId} className="border-b border-[#EFEDE7] py-4">
          <div className="flex justify-between gap-2">
            <p className="text-[15px] font-semibold">{k.userName}</p>
            <Chip tone={k.overallKpi < SP_THRESHOLD ? 'danger' : 'warn'}>
              KPI {k.overallKpi} · {k.grade}{k.overallKpi < SP_THRESHOLD ? ' · kandidat SP' : ''}
            </Chip>
          </div>
          <p className="mb-3 mt-1 text-sm text-[#4A4F57]">
            {k.totalLateJobs > 0 ? `${k.totalLateJobs} pekerjaan terlambat` : 'Tidak ada keterlambatan'}
            {k.totalWarnings ? ` · ${k.totalWarnings} surat teguran` : ''} dari {k.totalJobdesks} pekerjaan.
          </p>
          <div className="flex flex-wrap gap-2">
            <NavLink to="employee-warnings" onNavigate={onNavigate} className="inline-flex min-h-[40px] items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground">
              Surat peringatan
            </NavLink>
            <NavLink to="kpi" onNavigate={onNavigate} className="inline-flex min-h-[40px] items-center rounded-[10px] bg-secondary px-4 text-sm font-semibold">
              Lihat KPI
            </NavLink>
          </div>
        </div>
      ))}
      <div className="pt-4">
        <p className="text-sm font-semibold">Surat peringatan yang berlaku</p>
        {!warnings ? null : warnings.length === 0 ? (
          <p className="mt-1 text-sm text-[#4A4F57]">Tidak ada.</p>
        ) : warnings.map((w) => (
          <p key={w.id} className="mt-1 text-sm text-[#4A4F57]">{w.name} · {String(w.level).toUpperCase()} · periode {w.period}</p>
        ))}
      </div>
    </Card>
  );
}

function SecurityPanel({ security, onNavigate }) {
  return (
    <div className="mt-5 grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-5">
      <Card>
        <CardHead title="Akun" action={<NavLink to="pengguna" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">Kelola →</NavLink>} />
        <Row><span className="flex-1 text-sm">Pengguna aktif</span><span className="font-semibold">{security.activeUsers}</span></Row>
        <Row><span className="flex-1 text-sm">Dinonaktifkan</span><span className="font-semibold">{security.inactiveUsers}</span></Row>
        <Row><span className="flex-1 text-sm">Pendaftaran publik</span><span className="text-sm font-semibold text-[#0B4F4A]">Ditutup ✓</span></Row>
      </Card>
      <Card className={security.adminsWithout2FA.length ? 'border-[#F0D3A8]' : ''}>
        <CardHead title="Admin tanpa 2FA" hint="Akun non-karyawan sebaiknya memakai verifikasi 2 langkah." />
        {security.adminsWithout2FA.length === 0 ? <Empty>Semua admin sudah memakai 2FA.</Empty> : security.adminsWithout2FA.slice(0, 6).map((u) => (
          <Row key={u.id}><span className="flex-1 truncate text-sm">{u.name}</span><Chip tone="warn">{ROLE_LABELS[u.role] || u.role}</Chip></Row>
        ))}
      </Card>
      <Card>
        <CardHead title="Akun baru 30 hari" hint="Periksa bila ada akun yang tidak dikenal." />
        {security.recentAccounts.length === 0 ? <Empty>Tidak ada akun baru.</Empty> : security.recentAccounts.map((u) => (
          <Row key={u.id}>
            <span className="flex-1 truncate text-sm"><b>{u.name}</b> · {ROLE_LABELS[u.role] || u.role}</span>
            <span className="text-xs text-muted-foreground">{new Date(u.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
          </Row>
        ))}
      </Card>
    </div>
  );
}
