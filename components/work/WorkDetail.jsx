'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import JobdeskComments from '@/components/JobdeskComments';
import { dailyLogAPI, jobdeskAPI } from '@/lib/api';
import { taskDeadline, taskLabel } from '@/lib/task-deadline-rule';
import { Chip, NavLink, Skeleton, STATUS, deadlineTone, fmtDay, relDays } from '@/components/dashboard/parts';
import { ADMIN_ROLES, periodLabel } from './common';
import JobForm from './JobForm';

const field = 'w-full min-h-[44px] rounded-[10px] border border-input bg-white px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring';
const MAX_FILE_MB = 10;

const wibKey = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const localKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysTo = (key) => Math.round((Date.parse(key) - Date.parse(wibKey())) / 86400000);
const fmtDateTime = (d) => new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Form kirim hasil kerja: file, link, atau catatan */
function SubmitForm({ jobId, taskType, onDone, onCancel }) {
  const [kind, setKind] = useState('file');
  const [file, setFile] = useState(null);
  const [content, setContent] = useState('');
  const [notes, setNotes] = useState('');
  const [sending, setSending] = useState(false);
  const [drag, setDrag] = useState(false);

  const pickFile = (f) => {
    if (!f) return;
    if (f.size > MAX_FILE_MB * 1024 * 1024) return toast.error(`File maksimal ${MAX_FILE_MB} MB`);
    setFile(f);
  };

  const send = async (e) => {
    e.preventDefault();
    if (kind === 'file' && !file) return toast.error('Pilih file terlebih dahulu');
    if (kind !== 'file' && !content.trim()) return toast.error(kind === 'link' ? 'Isi link-nya' : 'Isi catatannya');
    if (kind === 'link' && !/^https?:\/\//i.test(content.trim())) return toast.error('Link harus diawali http:// atau https://');
    setSending(true);
    try {
      if (kind === 'file') {
        const fd = new FormData();
        fd.append('file', file);
        if (taskType) fd.append('taskType', taskType);
        fd.append('notes', notes);
        await jobdeskAPI.uploadSubmissionFile(jobId, fd);
      } else {
        await jobdeskAPI.createSubmission(jobId, {
          submissionType: kind,
          title: taskType ? taskLabel(taskType) : 'Hasil kerja',
          content: content.trim(),
          taskType: taskType || null,
          notes,
        });
      }
      toast.success('Hasil kerja terkirim. Atasan diberi tahu.');
      onDone();
    } catch (err) {
      toast.error(err.message || 'Gagal mengirim hasil kerja');
    } finally {
      setSending(false);
    }
  };

  return (
    <form onSubmit={send} className="mt-3 space-y-3 rounded-xl border border-border bg-[#FBFAF7] p-4">
      <div role="radiogroup" aria-label="Jenis hasil kerja" className="flex w-fit overflow-hidden rounded-[10px] border border-input">
        {[['file', 'File'], ['link', 'Link'], ['note', 'Catatan']].map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}
            className={`min-h-[40px] px-4 text-sm font-semibold ${kind === k ? 'bg-primary text-white' : 'bg-white text-[#3A3F46]'}`}>
            {l}
          </button>
        ))}
      </div>

      {kind === 'file' ? (
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pickFile(e.dataTransfer.files?.[0]); }}
          className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed p-5 text-center ${drag ? 'border-primary bg-[#F1F8F6]' : 'border-[#C9C5BB] bg-white'}`}
        >
          <input type="file" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
          {file ? (
            <span className="text-[15px]"><b>{file.name}</b> · {(file.size / 1024 / 1024).toFixed(1)} MB <span className="text-primary">(ganti)</span></span>
          ) : (
            <span className="text-[15px]">Tarik file ke sini atau <span className="font-semibold text-primary">pilih file</span></span>
          )}
          <span className="mt-1 text-xs text-muted-foreground">Excel, PDF, gambar · maks. {MAX_FILE_MB} MB</span>
        </label>
      ) : kind === 'link' ? (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Link</span>
          <input className={field} type="url" placeholder="https://drive.google.com/…" value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
      ) : (
        <label className="block">
          <span className="mb-1 block text-sm font-semibold">Catatan</span>
          <textarea className={`${field} py-2`} rows={3} value={content} onChange={(e) => setContent(e.target.value)} />
        </label>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Pesan untuk atasan <span className="font-normal text-muted-foreground">(opsional)</span></span>
        <input className={field} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={sending}>{sending ? 'Mengirim…' : 'Kirim hasil'}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Batal</Button>
      </div>
    </form>
  );
}

function SubmissionItem({ s, canDelete, onDelete }) {
  const label = s.submissionType === 'file' ? 'File' : s.submissionType === 'link' ? 'Link' : 'Catatan';
  const href = s.submissionType === 'note' ? null : s.content;
  return (
    <li className="flex items-start gap-3 rounded-lg border border-[#EFEDE7] bg-white px-3 py-2.5">
      <Chip tone={s.submissionType === 'file' ? 'ok' : s.submissionType === 'link' ? 'info' : 'muted'}>{label}</Chip>
      <div className="min-w-0 flex-1 text-sm">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-primary hover:underline">
            {s.fileName || s.content}
          </a>
        ) : (
          <p className="whitespace-pre-wrap">{s.content}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {s.submittedByName || '—'} · {fmtDateTime(s.createdAt)}
          {s.isLate ? <span className="font-semibold text-[#7A1A10]"> · terlambat {s.lateDays} hari</span> : ''}
        </p>
        {s.notes && <p className="mt-1 text-xs text-[#4A4F57]">“{s.notes}”</p>}
      </div>
      {canDelete && (
        <button type="button" onClick={() => onDelete(s)} className="text-xs font-semibold text-[#7A1A10] hover:underline">Hapus</button>
      )}
    </li>
  );
}

/** Detail satu pekerjaan: status, hasil per jenis pajak, komentar, log jam. */
export default function WorkDetail({ id, user, onNavigate }) {
  const [job, setJob] = useState(null);
  const [subs, setSubs] = useState([]);
  const [comments, setComments] = useState([]);
  const [error, setError] = useState(null);
  const [openForm, setOpenForm] = useState(null); // taskType | 'general' | null
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(null); // { kind, payload }
  const [showLog, setShowLog] = useState(false);
  const [log, setLog] = useState({ notes: '', hoursSpent: '', date: wibKey() });

  const isAdmin = ADMIN_ROLES.includes(user.role);
  const canDeleteJob = ['super_admin', 'owner'].includes(user.role);

  const load = useCallback(async () => {
    try {
      const [d, s, c] = await Promise.all([
        jobdeskAPI.getById(id),
        jobdeskAPI.getSubmissions(id),
        jobdeskAPI.getComments(id).catch(() => ({ comments: [] })),
      ]);
      setJob(d.jobdesk);
      setSubs(s.submissions || []);
      setComments(c.comments || []);
      setError(null);
    } catch (err) {
      setError(err.message || 'Pekerjaan tidak ditemukan');
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const tasks = useMemo(() => {
    if (!job) return [];
    return (job.taskTypes || []).map((t) => {
      const d = taskDeadline(t, job.periodMonth, job.periodYear, job.rekapLaporanDeadline);
      const due = d ? localKey(d) : null;
      const list = subs.filter((s) => s.taskType === t);
      return { type: t, label: taskLabel(t), due, daysLeft: due ? daysTo(due) : null, subs: list };
    });
  }, [job, subs]);
  const general = subs.filter((s) => !s.taskType || !(job?.taskTypes || []).includes(s.taskType));

  const setStatus = async (status) => {
    if (status === job.status) return;
    if (status === 'completed' && subs.length === 0 && !isAdmin) {
      return toast.error('Kirim minimal satu hasil kerja sebelum menandai selesai');
    }
    const missing = tasks.filter((t) => t.subs.length === 0);
    if (status === 'completed' && missing.length) {
      return setConfirm({ kind: 'complete', payload: missing });
    }
    await doSetStatus(status);
  };

  const doSetStatus = async (status) => {
    try {
      await jobdeskAPI.updateStatus(job.id, status);
      toast.success(`Status: ${STATUS[status].label}`);
      load();
    } catch (err) {
      toast.error(err.message || 'Gagal mengubah status');
    }
  };

  const deleteSub = async (s) => {
    try {
      await jobdeskAPI.deleteSubmission(s.id);
      toast.success('Hasil kerja dihapus');
      load();
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus');
    }
  };

  const deleteJob = async () => {
    try {
      await jobdeskAPI.delete(job.id);
      toast.success('Pekerjaan dihapus');
      onNavigate('jobdesk');
    } catch (err) {
      toast.error(err.message || 'Gagal menghapus pekerjaan');
    }
  };

  const saveLog = async (e) => {
    e.preventDefault();
    const hours = parseFloat(String(log.hoursSpent).replace(',', '.'));
    if (!log.notes.trim()) return toast.error('Isi apa yang dikerjakan');
    if (!(hours > 0 && hours <= 24)) return toast.error('Jam kerja antara 0,25 sampai 24');
    try {
      await dailyLogAPI.create({ jobdeskId: job.id, notes: log.notes.trim(), hoursSpent: hours, date: log.date });
      toast.success('Log jam kerja disimpan');
      setShowLog(false);
      setLog({ notes: '', hoursSpent: '', date: wibKey() });
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan log');
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-3xl">
        <NavLink to="jobdesk" onNavigate={onNavigate} className="text-sm font-semibold text-primary">← Pekerjaan</NavLink>
        <p role="alert" className="mt-4 rounded-lg border border-[#E9B8B0] bg-[#FDF0EE] p-4 text-[#7A1A10]">{error}</p>
      </div>
    );
  }
  if (!job) {
    return <div className="mx-auto max-w-5xl space-y-3"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  }

  const isMine = (s) => s.submittedBy === user.id;
  const assigned = (job.assignedUsers || []).map((u) => u.name).join(', ');

  return (
    <div className="mx-auto max-w-5xl">
      <NavLink to="jobdesk" onNavigate={onNavigate} className="text-sm font-semibold text-primary hover:underline">← Pekerjaan</NavLink>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <Chip tone={STATUS[job.status]?.tone}>{STATUS[job.status]?.label}</Chip>
            <Chip>Periode {periodLabel(job.periodMonth, job.periodYear)}</Chip>
          </div>
          <h2 className="mt-2 font-display text-[26px] font-bold leading-tight sm:text-[30px]">{job.title}</h2>
          <p className="mt-1 text-[15px] text-[#4A4F57]">
            {job.client?.name || 'Tanpa klien'}{job.client?.npwp ? ` · NPWP ${job.client.npwp}` : ''}
            {assigned ? ` · dikerjakan ${assigned}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setShowLog(true)}>Catat jam kerja</Button>
          <Button variant="outline" onClick={() => setEditing(true)}>Ubah</Button>
          {canDeleteJob && (
            <Button variant="outline" className="border-[#E9B8B0] text-[#7A1A10]" onClick={() => setConfirm({ kind: 'delete' })}>Hapus</Button>
          )}
        </div>
      </div>

      {/* Status */}
      <div className="mt-5">
        <div role="radiogroup" aria-label="Status pekerjaan" className="flex w-fit max-w-full overflow-hidden rounded-[10px] border border-input">
          {['pending', 'in_progress', 'completed'].map((st) => {
            const on = job.status === st;
            return (
              <button key={st} type="button" role="radio" aria-checked={on} onClick={() => setStatus(st)}
                className={`min-h-[44px] px-4 text-sm font-semibold sm:px-5 ${on ? (st === 'completed' ? 'bg-[#DDEFE9] text-[#0B4F4A]' : st === 'in_progress' ? 'bg-[#DCEBFA] text-[#1E4E8C]' : 'bg-secondary text-foreground') : 'bg-white text-muted-foreground hover:bg-secondary'}`}>
                {STATUS[st].label}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] text-muted-foreground">
          Hasil yang dikirim setelah tenggat jenis pajaknya tercatat terlambat dan memotong poin KPI.
        </p>
      </div>

      {job.description && (
        <div className="mt-5 rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Catatan</p>
          <p className="mt-1 whitespace-pre-wrap text-[15px] leading-relaxed">{job.description}</p>
        </div>
      )}

      {/* Hasil per jenis pajak */}
      <section className="mt-6" aria-labelledby="hasil-h">
        <h3 id="hasil-h" className="text-lg font-semibold">Hasil kerja per jenis tugas</h3>
        {tasks.length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">Belum ada jenis tugas. Pilih jenis pajak lewat tombol <b>Ubah</b> agar tenggat dihitung otomatis.</p>
        )}
        <div className="mt-3 space-y-3">
          {tasks.map((t) => {
            const done = t.subs.length > 0;
            const late = t.subs.some((s) => s.isLate);
            return (
              <div key={t.type} className="rounded-[14px] border border-border bg-card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-primary text-white' : 'border-2 border-[#C9C5BB] text-transparent'}`} aria-hidden="true">✓</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold">{t.label}</p>
                    <p className="text-[13px] text-muted-foreground">
                      Tenggat {t.due ? fmtDay(t.due) : '—'}
                      {done ? ` · ${t.subs.length} hasil${late ? ', ada yang terlambat' : ''}` : ''}
                    </p>
                  </div>
                  {done ? <Chip tone={late ? 'warn' : 'ok'}>{late ? 'Terlambat' : 'Terkirim'}</Chip> : <Chip tone={deadlineTone(t.daysLeft)}>{relDays(t.daysLeft)}</Chip>}
                  {openForm !== t.type && (
                    <Button size="sm" variant={done ? 'outline' : 'default'} onClick={() => setOpenForm(t.type)}>
                      {done ? '+ Hasil lagi' : 'Kirim hasil'}
                    </Button>
                  )}
                </div>
                {t.subs.length > 0 && (
                  <ul className="mt-3 space-y-2">
                    {t.subs.map((s) => <SubmissionItem key={s.id} s={s} canDelete={isAdmin || isMine(s)} onDelete={deleteSub} />)}
                  </ul>
                )}
                {openForm === t.type && (
                  <SubmitForm jobId={job.id} taskType={t.type} onCancel={() => setOpenForm(null)} onDone={() => { setOpenForm(null); load(); }} />
                )}
                <div className="mt-2">
                  <JobdeskComments user={user} jobdeskId={job.id} taskType={t.type} comments={comments} onCommentsChange={setComments} title="Komentar atasan" />
                </div>
              </div>
            );
          })}

          {/* Hasil umum */}
          <div className="rounded-[14px] border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold">Hasil lainnya</p>
                <p className="text-[13px] text-muted-foreground">Kertas kerja atau file pendukung yang tidak terkait satu jenis pajak.</p>
              </div>
              {openForm !== 'general' && <Button size="sm" variant="outline" onClick={() => setOpenForm('general')}>+ Tambah</Button>}
            </div>
            {general.length > 0 && (
              <ul className="mt-3 space-y-2">
                {general.map((s) => <SubmissionItem key={s.id} s={s} canDelete={isAdmin || isMine(s)} onDelete={deleteSub} />)}
              </ul>
            )}
            {openForm === 'general' && (
              <SubmitForm jobId={job.id} taskType={null} onCancel={() => setOpenForm(null)} onDone={() => { setOpenForm(null); load(); }} />
            )}
          </div>
        </div>
      </section>

      {/* Hanya atasan yang bisa berkomentar; tampilkan bila ada isi atau bisa diisi */}
      {(isAdmin || comments.some((c) => !c.taskType)) && (
        <section className="mt-6 rounded-[14px] border border-border bg-card p-4">
          <JobdeskComments user={user} jobdeskId={job.id} comments={comments} onCommentsChange={setComments} title="Diskusi pekerjaan" />
        </section>
      )}

      <JobForm open={editing} onOpenChange={setEditing} user={user} job={job} onSaved={load} />

      <Dialog open={showLog} onOpenChange={setShowLog}>
        <DialogContent>
          <DialogHeader><DialogTitle>Catat jam kerja</DialogTitle></DialogHeader>
          <form onSubmit={saveLog} className="space-y-4">
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">Apa yang dikerjakan</span>
              <textarea className={`${field} py-2`} rows={3} value={log.notes} onChange={(e) => setLog({ ...log, notes: e.target.value })} />
            </label>
            <div className="flex gap-3">
              <label className="block flex-1">
                <span className="mb-1 block text-sm font-semibold">Jam</span>
                <input className={field} inputMode="decimal" placeholder="mis. 2,5" value={log.hoursSpent} onChange={(e) => setLog({ ...log, hoursSpent: e.target.value })} />
              </label>
              <label className="block flex-1">
                <span className="mb-1 block text-sm font-semibold">Tanggal</span>
                <input className={field} type="date" value={log.date} max={wibKey()} onChange={(e) => setLog({ ...log, date: e.target.value })} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowLog(false)}>Batal</Button>
              <Button type="submit">Simpan</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          {confirm?.kind === 'delete' ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Hapus pekerjaan ini?</AlertDialogTitle>
                <AlertDialogDescription>Semua hasil kerja dan komentarnya ikut terhapus. Tindakan ini tidak bisa dibatalkan.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Batal</AlertDialogCancel>
                <AlertDialogAction className="bg-[#B42318] hover:bg-[#8F1C13]" onClick={deleteJob}>Hapus</AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Tandai selesai?</AlertDialogTitle>
                <AlertDialogDescription>
                  Belum ada hasil untuk: {(confirm?.payload || []).map((t) => t.label).join(', ')}. Tetap tandai pekerjaan ini selesai?
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Kembali</AlertDialogCancel>
                <AlertDialogAction onClick={() => doSetStatus('completed')}>Tetap selesai</AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
