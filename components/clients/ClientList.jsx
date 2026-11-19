'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { clientAPI, userAPI } from '@/lib/api';
import { Chip, Empty, NavLink, Skeleton, deadlineTone, fmtDay, relDays } from '@/components/dashboard/parts';
import ClientForm from './ClientForm';

const field = 'min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring';
const MANAGERS = ['super_admin', 'owner', 'pengurus'];

/** Daftar klien dengan ringkasan pekerjaan berjalan, tenggat terdekat, dan surat DJP. */
export default function ClientList({ user, onNavigate }) {
  const isKaryawan = user.role === 'karyawan';
  const canManage = MANAGERS.includes(user.role);
  const [clients, setClients] = useState(null);
  const [overview, setOverview] = useState({});
  const [people, setPeople] = useState([]);
  const [q, setQ] = useState('');
  const [pic, setPic] = useState('');
  const [status, setStatus] = useState('active');
  const [needsAttention, setNeedsAttention] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const load = () => {
    clientAPI.getAll({ all: true }).then((r) => setClients(r.clients || [])).catch((e) => { toast.error(e.message); setClients([]); });
    clientAPI.overview().then((r) => setOverview(r.byClient || {})).catch(() => setOverview({}));
  };

  useEffect(() => {
    load();
    if (!isKaryawan) userAPI.getList().then((r) => setPeople((r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role)))).catch(() => {});
  }, [isKaryawan]);

  const rows = useMemo(() => {
    if (!clients) return [];
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, '');
    return clients
      .filter((c) => (status === 'all' ? true : status === 'active' ? c.isActive !== false : c.isActive === false))
      .map((c) => {
        const o = overview[c.id] || {};
        // PIC resmi (client_assignments) bila ada; jika belum diatur, orang yang
        // mengerjakan pekerjaan klien ini — begitulah penugasan berjalan selama ini.
        const official = c.assignments || [];
        return { ...c, o, pics: official.length ? official : (o.jobPics || []), picFromJobs: !official.length };
      })
      .filter((c) => !pic || c.pics.some((a) => a.userId === pic))
      .filter((c) => !term
        || c.name?.toLowerCase().includes(term)
        || c.groupName?.toLowerCase().includes(term)
        || (digits.length >= 3 && (c.npwp || '').replace(/\D/g, '').includes(digits)))
      .filter((c) => !needsAttention || c.o.overdue > 0 || c.o.sp2dk > 0)
      .sort((a, b) => (b.o.overdue || 0) - (a.o.overdue || 0) || (b.o.sp2dk || 0) - (a.o.sp2dk || 0) || a.name.localeCompare(b.name));
  }, [clients, overview, q, pic, status, needsAttention]);

  const activeCount = clients ? clients.filter((c) => c.isActive !== false).length : 0;
  const attention = clients ? clients.filter((c) => (overview[c.id]?.overdue || 0) > 0 || (overview[c.id]?.sp2dk || 0) > 0).length : 0;

  return (
    <div className="mx-auto max-w-7xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-2xl text-[15px] text-[#4A4F57]">
          {isKaryawan ? 'Klien yang Anda tangani.' : `${clients?.length ?? '…'} klien · ${activeCount} aktif.`}{' '}
          Klik klien untuk melihat kalender kewajiban pajaknya.
        </p>
        {canManage && <Button onClick={() => setShowForm(true)}>+ Klien</Button>}
      </div>

      <form className="mt-5 flex flex-wrap gap-2.5" role="search" onSubmit={(e) => e.preventDefault()}>
        <label className="flex min-w-[220px] flex-[1_1_260px]">
          <span className="sr-only">Cari</span>
          <input type="search" className={`${field} w-full`} placeholder="Cari nama, group, atau NPWP" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {!isKaryawan && (
          <label>
            <span className="sr-only">PIC</span>
            <select className={field} value={pic} onChange={(e) => setPic(e.target.value)}>
              <option value="">Semua PIC</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        <label>
          <span className="sr-only">Status klien</span>
          <select className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="all">Semua</option>
          </select>
        </label>
        <button type="button" aria-pressed={needsAttention} onClick={() => setNeedsAttention((v) => !v)}
          className={`min-h-[44px] rounded-[10px] px-3.5 text-sm font-semibold ${needsAttention ? 'bg-[#1A1D21] text-white' : 'border border-[#E9B8B0] bg-white text-[#7A1A10]'}`}>
          Perlu perhatian {attention}
        </button>
      </form>

      <section className="mt-4 overflow-hidden rounded-[14px] border border-border bg-card" aria-label="Daftar klien" aria-busy={!clients}>
        {!clients ? (
          <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-8 text-center"><Empty>{q || pic || needsAttention ? 'Tidak ada klien yang cocok.' : 'Belum ada klien.'}</Empty></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className="px-4 py-2.5">Klien</th>
                  <th scope="col" className="px-3 py-2.5">NPWP</th>
                  {!isKaryawan && <th scope="col" className="px-3 py-2.5">PIC</th>}
                  <th scope="col" className="px-3 py-2.5">Pekerjaan berjalan</th>
                  <th scope="col" className="px-3 py-2.5">Tenggat terdekat</th>
                  <th scope="col" className="px-3 py-2.5 pr-5">Surat DJP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className={`border-b border-[#EFEDE7] hover:bg-[#FBFAF7] ${c.o.overdue ? 'bg-[#FDF6F4]' : ''}`}>
                    <td className="max-w-[320px] px-4 py-3">
                      <NavLink to="klien" sub={c.id} onNavigate={onNavigate} className="font-semibold text-foreground hover:text-primary hover:underline">{c.name}</NavLink>
                      <span className="block text-[13px] text-muted-foreground">
                        {[c.groupName, c.isPkp ? 'PKP' : null, c.isUmkm ? 'UMKM' : null, c.isActive === false ? 'nonaktif' : null].filter(Boolean).join(' · ') || '—'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">{c.npwp || <span className="text-muted-foreground">—</span>}</td>
                    {!isKaryawan && (
                      <td className="px-3 py-3">
                        {c.pics.length ? c.pics.map((a) => a.userName).join(', ') : <Chip tone="warn">belum ada</Chip>}
                      </td>
                    )}
                    <td className="whitespace-nowrap px-3 py-3">
                      {c.o.open ? <>{c.o.open} berjalan{c.o.overdue ? <span className="ml-1.5"><Chip tone="danger">{c.o.overdue} terlambat</Chip></span> : null}</> : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {c.o.nextDeadline ? <Chip tone={deadlineTone(c.o.nextDays)}>{c.o.nextDays > 1 ? fmtDay(c.o.nextDeadline) : relDays(c.o.nextDays)}</Chip> : <span className="text-muted-foreground">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 pr-5">
                      {c.o.sp2dk ? <Chip tone="warn">SP2DK {c.o.sp2dk}</Chip> : null}
                      {c.o.teguran ? <span className="ml-1"><Chip>{c.o.teguran} teguran</Chip></span> : null}
                      {!c.o.sp2dk && !c.o.teguran ? <span className="text-muted-foreground">—</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ClientForm open={showForm} onOpenChange={setShowForm} onSaved={(id) => (id ? onNavigate('klien', id) : load())} />
    </div>
  );
}
