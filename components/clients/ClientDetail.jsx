'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import PageTabs from '@/components/PageTabs';
import { clientAPI, userAPI, workAPI } from '@/lib/api';
import { Chip, Empty, NavLink, Skeleton, STATUS, deadlineTone, fmtDay, relDays } from '@/components/dashboard/parts';
import { periodLabel } from '@/components/work/common';
import ClientForm from './ClientForm';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const CELL = {
  done: { text: '✓', cls: 'bg-[#DDEFE9] text-[#0B4F4A]', label: 'selesai' },
  late: { text: '!', cls: 'bg-[#FCE7C8] text-[#7A4100]', label: 'dikirim terlambat' },
  open: { text: '…', cls: 'bg-[#DCEBFA] text-[#1E4E8C]', label: 'belum, tenggat belum lewat' },
  overdue: { text: '✕', cls: 'bg-[#F6D4CF] text-[#7A1A10]', label: 'belum, lewat tenggat' },
};
const MANAGERS = ['super_admin', 'owner', 'pengurus'];
const ASSIGNERS = ['super_admin', 'owner', 'pengurus', 'sdm'];

function ObligationGrid({ clientId, onNavigate }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    clientAPI.obligations(clientId, year).then(setData).catch((e) => { toast.error(e.message); setData({ rows: [] }); });
  }, [clientId, year]);

  return (
    <section className="overflow-hidden rounded-[14px] border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-4">
        <h3 className="text-lg font-semibold">Kewajiban pajak per periode</h3>
        <div className="flex overflow-hidden rounded-[10px] border border-input" role="group" aria-label="Tahun">
          {[thisYear - 1, thisYear].map((y) => (
            <button key={y} type="button" aria-pressed={year === y} onClick={() => setYear(y)}
              className={`min-h-[40px] px-4 text-sm font-semibold ${year === y ? 'bg-[#1A1D21] text-white' : 'bg-white text-[#3A3F46]'}`}>{y}</button>
          ))}
        </div>
      </div>
      {!data ? (
        <div className="px-5 pb-5"><Skeleton className="h-40" /></div>
      ) : data.rows.length === 0 ? (
        <div className="px-5 pb-6"><Empty>Belum ada pekerjaan berperiode untuk klien ini di {year}.</Empty></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-y border-border text-xs font-semibold text-muted-foreground">
                <th scope="col" className="sticky left-0 bg-card px-5 py-2 text-left">Kewajiban</th>
                {MONTHS.map((m) => <th key={m} scope="col" className="px-1.5 py-2 text-center">{m}</th>)}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.type} className="border-b border-[#EFEDE7]">
                  <th scope="row" className="sticky left-0 whitespace-nowrap bg-card px-5 py-2 text-left font-medium">{r.label}</th>
                  {MONTHS.map((m, i) => {
                    const c = r.months[i + 1];
                    if (!c) return <td key={m} className="px-1.5 py-2 text-center text-[#B5B9BF]" aria-label={`${m}: tidak ada pekerjaan`}>·</td>;
                    const s = CELL[c.status];
                    return (
                      <td key={m} className="px-1.5 py-2 text-center">
                        <NavLink to="jobdesk" sub={c.jobId} onNavigate={onNavigate}
                          className={`inline-flex h-7 w-8 items-center justify-center rounded-md font-bold ${s.cls} hover:ring-2 hover:ring-primary`}
                          aria-label={`${r.label} periode ${m}: ${s.label}${c.due ? `, tenggat ${fmtDay(c.due)}` : ''}`}
                          title={`${s.label}${c.due ? ` · tenggat ${fmtDay(c.due)}` : ''}`}>
                          {s.text}
                        </NavLink>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-[#EFEDE7] px-5 py-3 text-[13px] text-[#4A4F57]">
        ✓ selesai · ! dikirim terlambat · … belum, tenggat belum lewat · ✕ belum, lewat tenggat · · tidak ada pekerjaan. Klik sel untuk membuka pekerjaannya.
      </p>
    </section>
  );
}

function ClientJobs({ clientId, onNavigate }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    workAPI.list({ status: 'all', clientId }).then(setData).catch(() => setData({ items: [] }));
  }, [clientId]);
  if (!data) return <Skeleton className="h-40" />;
  if (!data.items.length) return <Empty>Belum ada pekerjaan untuk klien ini (yang berjalan atau selesai 90 hari terakhir).</Empty>;
  return (
    <section className="overflow-hidden rounded-[14px] border border-border bg-card">
      {data.items.map((j) => (
        <NavLink key={j.id} to="jobdesk" sub={j.id} onNavigate={onNavigate} className="flex flex-wrap items-center gap-3 border-b border-[#EFEDE7] px-5 py-3 text-foreground last:border-b-0 hover:bg-[#FBFAF7]">
          <Chip tone={STATUS[j.status]?.tone}>{STATUS[j.status]?.label}</Chip>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{j.title}</span>
            <span className="block text-[13px] text-muted-foreground">{periodLabel(j.periodMonth, j.periodYear)} · {j.assignees.map((a) => a.name).join(', ') || 'tanpa PIC'}</span>
          </span>
          {j.open && j.deadline ? <Chip tone={deadlineTone(j.daysLeft)}>{j.daysLeft > 1 ? fmtDay(j.deadline) : relDays(j.daysLeft)}</Chip> : null}
        </NavLink>
      ))}
    </section>
  );
}

function PicManager({ client, jobPics = [], canAssign, onChanged }) {
  const [people, setPeople] = useState([]);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (canAssign) userAPI.getList().then((r) => setPeople((r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role)))).catch(() => {});
  }, [canAssign]);
  const assigned = client.assignments || [];
  const run = async (fn, ok) => {
    setBusy(true);
    try { await fn(); toast.success(ok); onChanged(); } catch (e) { toast.error(e.message || 'Gagal'); } finally { setBusy(false); }
  };
  return (
    <div>
      <p className="text-[13px] text-muted-foreground">PIC</p>
      {assigned.length === 0 && jobPics.length > 0 ? (
        <div className="mt-0.5">
          <p className="text-[15px] font-medium">{jobPics.map((p) => p.userName).join(', ')}</p>
          <p className="text-xs text-muted-foreground">dari pekerjaan klien ini</p>
          {canAssign && (
            <button type="button" disabled={busy} className="mt-1 text-xs font-semibold text-primary hover:underline"
              onClick={() => run(async () => {
                for (const [i, p] of jobPics.entries()) await clientAPI.assignEmployee(client.id, p.userId, i === 0);
              }, 'PIC resmi disimpan')}>
              Jadikan PIC resmi
            </button>
          )}
        </div>
      ) : assigned.length === 0 ? <p className="mt-0.5 text-[15px] font-medium text-[#7A4100]">Belum ada</p> : (
        <ul className="mt-1 space-y-1">
          {assigned.map((a) => (
            <li key={a.userId} className="flex items-center gap-2 text-[15px]">
              <span className="font-medium">{a.userName}</span>
              {a.isPrimary && <Chip tone="ok">utama</Chip>}
              {canAssign && (
                <button type="button" disabled={busy} className="ml-auto text-xs font-semibold text-[#7A1A10] hover:underline"
                  onClick={() => run(() => clientAPI.unassignEmployee(client.id, a.userId), 'PIC dilepas')}>Lepas</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAssign && (
        <div className="mt-2 flex gap-2">
          <label className="flex-1"><span className="sr-only">Tambah PIC</span>
            <select className="min-h-[40px] w-full rounded-[10px] border border-input bg-white px-2 text-sm" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">+ Tambah PIC…</option>
              {people.filter((p) => !assigned.some((a) => a.userId === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <Button size="sm" disabled={!pick || busy} onClick={() => run(() => clientAPI.assignEmployee(client.id, pick, assigned.length === 0), 'PIC ditambahkan').then(() => setPick(''))}>Tambah</Button>
        </div>
      )}
    </div>
  );
}

/** Detail klien: data, PIC, kalender kewajiban pajak, pekerjaan. */
export default function ClientDetail({ id, user, onNavigate }) {
  const [client, setClient] = useState(null);
  const [jobPics, setJobPics] = useState([]);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('kewajiban');
  const [editing, setEditing] = useState(false);
  const canManage = MANAGERS.includes(user.role);

  const load = useCallback(() => {
    clientAPI.getById(id).then((r) => { setClient(r.client); setError(null); }).catch((e) => setError(e.message || 'Klien tidak ditemukan'));
    clientAPI.overview().then((r) => setJobPics(r.byClient?.[id]?.jobPics || [])).catch(() => setJobPics([]));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <NavLink to="klien" onNavigate={onNavigate} className="text-sm font-semibold text-primary">← Klien</NavLink>
        <p role="alert" className="mt-4 rounded-lg border border-[#E9B8B0] bg-[#FDF0EE] p-4 text-[#7A1A10]">{error}</p>
      </div>
    );
  }
  if (!client) return <div className="mx-auto max-w-6xl space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-28" /><Skeleton className="h-64" /></div>;

  const info = [
    ['NPWP', client.npwp],
    ['Kontak', client.contactPerson],
    ['Telepon', client.phone],
    ['Email', client.email],
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <NavLink to="klien" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">← Klien</NavLink>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap gap-2">
            {client.isPkp && <Chip tone="info">PKP</Chip>}
            {client.isUmkm && <Chip tone="info">UMKM</Chip>}
            {client.isActive === false && <Chip tone="warn">Nonaktif</Chip>}
            {client.groupName && <Chip>Group {client.groupName}</Chip>}
          </div>
          <h2 className="mt-2 font-display text-[26px] font-bold leading-tight sm:text-[30px]">{client.name}</h2>
          {client.address && <p className="mt-1 max-w-2xl text-[15px] text-[#4A4F57]">{client.address}</p>}
        </div>
        {canManage && <Button variant="outline" onClick={() => setEditing(true)}>Ubah data</Button>}
      </div>

      <section className="mt-5 grid gap-5 rounded-[14px] border border-border bg-card p-5 sm:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]">
        {info.map(([k, v]) => (
          <div key={k}>
            <p className="text-[13px] text-muted-foreground">{k}</p>
            <p className="mt-0.5 break-words text-[15px] font-medium">{v || '—'}</p>
          </div>
        ))}
        <div className="sm:col-span-2 sm:min-w-[260px]">
          <PicManager client={client} jobPics={jobPics} canAssign={ASSIGNERS.includes(user.role)} onChanged={load} />
        </div>
      </section>

      <div className="mt-6">
        <PageTabs
          tabs={[{ id: 'kewajiban', label: 'Kewajiban pajak' }, { id: 'pekerjaan', label: 'Pekerjaan' }]}
          active={tab}
          onChange={setTab}
          label="Bagian klien"
        />
        {tab === 'kewajiban' ? <ObligationGrid clientId={client.id} onNavigate={onNavigate} /> : <ClientJobs clientId={client.id} onNavigate={onNavigate} />}
      </div>

      <ClientForm open={editing} onOpenChange={setEditing} client={client} onSaved={load} />
    </div>
  );
}
