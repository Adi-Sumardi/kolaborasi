'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import PageTabs from '@/components/PageTabs';
import TodoPageKanban from '@/components/pages/TodoPageKanban';
import { jobdeskAPI, userAPI, workAPI } from '@/lib/api';
import { Chip, Empty, NavLink, Skeleton, STATUS, deadlineTone, fmtDay, relDays } from '@/components/dashboard/parts';
import { ADMIN_ROLES, periodLabel, recentPeriods } from './common';
import JobForm from './JobForm';
import MonthlyWizard from './MonthlyWizard';

const field = 'min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring';

const STATUS_FILTERS = [
  { id: 'open', label: 'Belum selesai' },
  { id: 'overdue', label: 'Terlambat', tone: 'danger' },
  { id: 'pending', label: 'Belum mulai' },
  { id: 'in_progress', label: 'Dikerjakan' },
  { id: 'completed', label: 'Selesai' },
  { id: 'all', label: 'Semua' },
];

function DeadlineChip({ job }) {
  if (!job.open) return <span className="text-sm text-muted-foreground">selesai</span>;
  if (!job.deadline) return <Chip>tanpa tenggat</Chip>;
  return <Chip tone={deadlineTone(job.daysLeft)}>{job.daysLeft > 1 ? fmtDay(job.deadline) : relDays(job.daysLeft)}</Chip>;
}

function TaskProgress({ job }) {
  if (!job.tasks.length) return <span className="text-muted-foreground">—</span>;
  return (
    <span title={job.tasks.map((t) => `${t.label}: ${t.done ? 'ada hasil' : 'belum'}`).join('\n')}>
      {job.tasksDone}/{job.tasks.length} tugas
    </span>
  );
}

/**
 * Daftar pekerjaan. Karyawan: tab Belum selesai / Selesai / Catatan pribadi.
 * Admin: filter status + periode + orang, aksi massal.
 */
export default function WorkList({ user, sub, onSubChange, onNavigate }) {
  const isAdmin = ADMIN_ROLES.includes(user.role);
  const isKaryawan = user.role === 'karyawan';
  const tab = sub === 'catatan' ? 'catatan' : 'daftar';

  const [status, setStatus] = useState(sub === 'selesai' ? 'completed' : 'open');
  const [period, setPeriod] = useState('');
  const [assignee, setAssignee] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [data, setData] = useState(null);
  const [people, setPeople] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showWizard, setShowWizard] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    if (user.role !== 'karyawan') {
      userAPI.getList().then((r) => setPeople((r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role)))).catch(() => {});
    }
  }, [user.role]);

  const load = useCallback(async () => {
    const [m, y] = period ? period.split('-').map(Number) : [null, null];
    try {
      const res = await workAPI.list({ status, periodMonth: m, periodYear: y, assignee: assignee || null, search: debounced || null });
      setData(res);
      setSelected(new Set());
    } catch (err) {
      toast.error(err.message || 'Gagal memuat pekerjaan');
      setData({ items: [], total: 0, counts: {} });
    }
  }, [status, period, assignee, debounced]);

  useEffect(() => { if (tab === 'daftar') load(); }, [load, tab]);

  const periods = useMemo(() => recentPeriods(13), []);
  const items = data?.items || [];
  const allChecked = items.length > 0 && items.every((j) => selected.has(j.id));
  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const bulk = async (fn, okMsg) => {
    setBusy(true);
    let ok = 0;
    for (const id of selected) {
      try { await fn(id); ok += 1; } catch { /* lanjutkan yang lain */ }
    }
    setBusy(false);
    if (ok) toast.success(`${okMsg}: ${ok} pekerjaan`);
    if (ok < selected.size) toast.error(`${selected.size - ok} pekerjaan gagal diproses`);
    load();
  };

  const tabs = isKaryawan
    ? [{ id: 'daftar', label: 'Pekerjaan' }, { id: 'catatan', label: 'Catatan pribadi' }]
    : [{ id: 'daftar', label: 'Pekerjaan tim' }, { id: 'catatan', label: 'Catatan pribadi' }];

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-2xl text-[15px] text-[#4A4F57]">
          {isKaryawan
            ? 'Semua tugas Anda di satu tempat. Buka pekerjaan untuk mengirim hasil per jenis pajak.'
            : 'Pantau pekerjaan seluruh tim. Tenggat dihitung otomatis per jenis pajak.'}
        </p>
        {tab === 'daftar' && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowWizard(true)}>
              {isAdmin ? 'Bagikan pekerjaan bulanan' : 'Buat pekerjaan bulan ini'}
            </Button>
            <Button onClick={() => setShowForm(true)}>+ Pekerjaan</Button>
          </div>
        )}
      </div>

      <div className="mt-4">
        <PageTabs tabs={tabs} active={tab} onChange={(t) => onSubChange(t === 'daftar' ? null : t)} label="Bagian pekerjaan" />
      </div>

      {tab === 'catatan' ? (
        <TodoPageKanban user={user} />
      ) : (
        <>
          {/* Filter */}
          <form className="flex flex-wrap gap-2.5" role="search" onSubmit={(e) => e.preventDefault()}>
            <label className="flex min-w-[220px] flex-[1_1_240px]">
              <span className="sr-only">Cari</span>
              <input type="search" className={`${field} w-full`} placeholder="Cari judul atau klien" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <label>
              <span className="sr-only">Periode pajak</span>
              <select className={field} value={period} onChange={(e) => setPeriod(e.target.value)}>
                <option value="">Semua periode</option>
                {periods.map((p) => <option key={`${p.month}-${p.year}`} value={`${p.month}-${p.year}`}>{p.label}</option>)}
              </select>
            </label>
            {!isKaryawan && (
              <label>
                <span className="sr-only">Orang</span>
                <select className={field} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
                  <option value="">Semua orang</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
          </form>

          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter status">
            {STATUS_FILTERS.map((f) => {
              const on = status === f.id;
              const n = data?.counts?.[f.id];
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => { setStatus(f.id); if (isKaryawan) onSubChange(f.id === 'completed' ? 'selesai' : null); }}
                  className={`min-h-[36px] rounded-full px-3.5 text-[13px] font-semibold transition-colors ${
                    on ? 'bg-[#1A1D21] text-white'
                      : f.tone === 'danger' && n ? 'border border-[#E9B8B0] bg-white text-[#7A1A10]'
                        : 'border border-input bg-white text-[#3A3F46] hover:bg-secondary'
                  }`}
                >
                  {f.label}{n != null ? ` ${n}` : ''}
                </button>
              );
            })}
          </div>
          {!period && status === 'completed' && (
            <p className="mt-2 text-xs text-muted-foreground">Tanpa filter periode, yang tampil adalah pekerjaan selesai 90 hari terakhir.</p>
          )}

          {/* Aksi massal (admin) */}
          {isAdmin && selected.size > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#CFE7E2] bg-[#F1F8F6] px-4 py-2.5">
              <span className="text-sm font-semibold">{selected.size} dipilih</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => bulk((id) => jobdeskAPI.updateStatus(id, 'in_progress'), 'Ditandai dikerjakan')}>Tandai dikerjakan</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => bulk((id) => jobdeskAPI.updateStatus(id, 'completed'), 'Ditandai selesai')}>Tandai selesai</Button>
              {['super_admin', 'owner'].includes(user.role) && (
                <Button size="sm" variant="outline" disabled={busy} className="border-[#E9B8B0] text-[#7A1A10]" onClick={() => setConfirmDelete(true)}>Hapus</Button>
              )}
              <button type="button" className="ml-auto text-sm text-muted-foreground hover:underline" onClick={() => setSelected(new Set())}>Batal pilih</button>
            </div>
          )}

          {/* Daftar */}
          <section className="mt-4 overflow-hidden rounded-[14px] border border-border bg-card" aria-label="Daftar pekerjaan" aria-busy={!data}>
            {!data ? (
              <div className="space-y-2 p-4">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : items.length === 0 ? (
              <div className="px-6 py-8 text-center">
                <Empty>
                  {debounced || period || assignee ? 'Tidak ada pekerjaan yang cocok dengan filter.' : status === 'open' ? 'Tidak ada pekerjaan yang belum selesai.' : 'Belum ada pekerjaan.'}
                </Empty>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {isAdmin && (
                        <th scope="col" className="w-10 px-4 py-2.5">
                          <input type="checkbox" aria-label="Pilih semua" className="h-4 w-4 accent-[#0F766E]" checked={allChecked}
                            onChange={() => setSelected(allChecked ? new Set() : new Set(items.map((j) => j.id)))} />
                        </th>
                      )}
                      <th scope="col" className="px-4 py-2.5">Pekerjaan</th>
                      {!isKaryawan && <th scope="col" className="px-3 py-2.5">PIC</th>}
                      <th scope="col" className="px-3 py-2.5">Status</th>
                      <th scope="col" className="px-3 py-2.5">Tenggat</th>
                      <th scope="col" className="px-3 py-2.5">Progres</th>
                      <th scope="col" className="px-3 py-2.5 pr-5">Periode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((j) => (
                      <tr key={j.id} className={`border-b border-[#EFEDE7] hover:bg-[#FBFAF7] ${j.overdue ? 'bg-[#FDF6F4]' : ''}`}>
                        {isAdmin && (
                          <td className="px-4 py-3">
                            <input type="checkbox" aria-label={`Pilih ${j.title}`} className="h-4 w-4 accent-[#0F766E]" checked={selected.has(j.id)} onChange={() => toggle(j.id)} />
                          </td>
                        )}
                        <td className="max-w-[360px] px-4 py-3">
                          <NavLink to="jobdesk" sub={j.id} onNavigate={onNavigate} className="block font-semibold text-foreground hover:text-primary hover:underline">
                            {j.title}
                          </NavLink>
                          <span className="block truncate text-[13px] text-muted-foreground">{j.client || 'Tanpa klien'}</span>
                        </td>
                        {!isKaryawan && (
                          <td className="whitespace-nowrap px-3 py-3">{j.assignees.map((a) => a.name).join(', ') || <span className="text-muted-foreground">—</span>}</td>
                        )}
                        <td className="whitespace-nowrap px-3 py-3"><Chip tone={STATUS[j.status]?.tone}>{STATUS[j.status]?.label || j.status}</Chip></td>
                        <td className="whitespace-nowrap px-3 py-3"><DeadlineChip job={j} /></td>
                        <td className="whitespace-nowrap px-3 py-3"><TaskProgress job={j} /></td>
                        <td className="whitespace-nowrap px-3 py-3 pr-5 text-muted-foreground">{periodLabel(j.periodMonth, j.periodYear)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {data && data.total > items.length && (
            <p className="mt-2 text-xs text-muted-foreground">Menampilkan {items.length} dari {data.total}. Persempit dengan filter periode atau orang.</p>
          )}
        </>
      )}

      <JobForm open={showForm} onOpenChange={setShowForm} user={user} onSaved={(id) => (id ? onNavigate('jobdesk', id) : load())} />
      <MonthlyWizard open={showWizard} onOpenChange={setShowWizard} user={user} onDone={load} />

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus {selected.size} pekerjaan?</AlertDialogTitle>
            <AlertDialogDescription>Hasil kerja dan komentar di pekerjaan ini ikut terhapus. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction className="bg-[#B42318] hover:bg-[#8F1C13]" onClick={() => bulk((id) => jobdeskAPI.delete(id), 'Dihapus')}>
              Hapus
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
