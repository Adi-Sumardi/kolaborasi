// Daftar pekerjaan (jobdesk) dengan tenggat & keterlambatan yang sudah dihitung
// memakai aturan tunggal lib/task-deadline-rule.js. Dipakai beranda
// (lib/dashboard.js) dan halaman Pekerjaan (GET /api/work).

import { query } from '@/lib/db';
import { taskDeadline, taskLabel } from '@/lib/task-deadline-rule';

// Tanggal kalender (YYYY-MM-DD) di WIB — server berjalan di UTC
export const wibDate = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
export const dateKey = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const daysBetween = (fromKey, toKey) => Math.round((Date.parse(toKey) - Date.parse(fromKey)) / 86400000);

/**
 * @param {object} f
 * @param {string} [f.onlyUserId]   hanya pekerjaan yang ditugaskan ke user ini
 * @param {number} [f.periodMonth]  filter periode (bila diisi bersama periodYear)
 * @param {number} [f.periodYear]
 * @param {string} [f.search]       judul / nama klien
 * @param {number} [f.doneWithinDays=60] pekerjaan selesai yang ikut dimuat (tanpa filter periode)
 */
export async function loadJobs(f = {}) {
  const params = [];
  const where = [];
  const p = (v) => { params.push(v); return `$${params.length}`; };

  if (f.clientId) {
    where.push(`j.client_id = ${p(f.clientId)}`);
  }
  if (f.onlyUserId) {
    where.push(`EXISTS (SELECT 1 FROM jobdesk_assignments x WHERE x.jobdesk_id = j.id AND x.user_id = ${p(f.onlyUserId)})`);
  }
  if (f.periodMonth && f.periodYear) {
    where.push(`j.period_month = ${p(Number(f.periodMonth))} AND j.period_year = ${p(Number(f.periodYear))}`);
  } else {
    where.push(`(j.status <> 'completed' OR j.updated_at > NOW() - make_interval(days => ${p(Number(f.doneWithinDays ?? 60))}))`);
  }
  if (f.search) {
    const s = p(`%${f.search}%`);
    where.push(`(j.title ILIKE ${s} OR c.name ILIKE ${s})`);
  }

  const { rows } = await query(
    `SELECT j.id, j.title, j.status, j.due_date, j.period_month, j.period_year,
            j.task_types, j.rekap_laporan_deadline, j.updated_at, j.created_at,
            j.client_id, c.name AS client_name,
            COALESCE(
              (SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name)
                 FROM jobdesk_assignments ja JOIN users u ON u.id = ja.user_id
                WHERE ja.jobdesk_id = j.id), '[]') AS assignees,
            COALESCE(
              (SELECT array_agg(DISTINCT s.task_type) FROM jobdesk_submissions s
                WHERE s.jobdesk_id = j.id AND s.task_type IS NOT NULL), '{}') AS done_types,
            (SELECT COUNT(*)::int FROM jobdesk_submissions s WHERE s.jobdesk_id = j.id) AS submission_count
       FROM jobdesks j
       LEFT JOIN clients c ON c.id = j.client_id
      WHERE ${where.join(' AND ')}
      LIMIT 2000`,
    params
  );

  const today = wibDate();
  return rows.map((j) => {
    const tasks = (j.task_types || []).map((t) => {
      const d = taskDeadline(t, j.period_month, j.period_year, j.rekap_laporan_deadline);
      return { type: t, label: taskLabel(t), due: d ? dateKey(d) : null, done: j.status === 'completed' || (j.done_types || []).includes(t) };
    });
    const openDues = tasks.filter((t) => !t.done && t.due).map((t) => t.due).sort();
    const allDues = tasks.map((t) => t.due).filter(Boolean).sort();
    const deadline = j.due_date ? wibDate(j.due_date) : (openDues[0] || allDues[0] || null);
    const open = j.status !== 'completed';
    return {
      id: j.id,
      title: j.title,
      status: j.status,
      clientId: j.client_id,
      client: j.client_name,
      assignees: j.assignees,
      assigneeIds: j.assignees.map((a) => a.id),
      submissionCount: j.submission_count,
      periodMonth: j.period_month,
      periodYear: j.period_year,
      updatedAt: j.updated_at,
      createdAt: j.created_at,
      tasks,
      tasksDone: tasks.filter((t) => t.done).length,
      deadline,
      open,
      overdue: open && !!deadline && deadline < today,
      daysLeft: deadline ? daysBetween(today, deadline) : null,
    };
  });
}

export const byDeadline = (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999');

/**
 * GET /api/work — daftar pekerjaan untuk halaman Pekerjaan.
 * Karyawan: hanya miliknya. Admin: semua, bisa difilter per orang.
 * status: open | overdue | pending | in_progress | completed | all
 */
export async function listWork(user, q) {
  const isKaryawan = user.role === 'karyawan';
  const jobs = await loadJobs({
    onlyUserId: isKaryawan ? user.userId : (q.assignee || null),
    clientId: q.clientId || null,
    periodMonth: q.periodMonth,
    periodYear: q.periodYear,
    search: q.search,
    doneWithinDays: 90,
  });

  const counts = {
    all: jobs.length,
    open: jobs.filter((j) => j.open).length,
    overdue: jobs.filter((j) => j.overdue).length,
    pending: jobs.filter((j) => j.status === 'pending').length,
    in_progress: jobs.filter((j) => j.status === 'in_progress').length,
    completed: jobs.filter((j) => j.status === 'completed').length,
  };

  const status = q.status || 'open';
  const filtered = jobs.filter((j) => {
    if (status === 'all') return true;
    if (status === 'open') return j.open;
    if (status === 'overdue') return j.overdue;
    return j.status === status;
  });

  // Belum selesai: tenggat terdekat dulu. Selesai: terbaru dulu.
  filtered.sort((a, b) => (a.open && b.open ? byDeadline(a, b) : new Date(b.updatedAt) - new Date(a.updatedAt)));

  return { items: filtered.slice(0, 300), total: filtered.length, counts };
}
