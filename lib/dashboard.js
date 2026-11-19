// Data beranda per peran (GET /api/dashboard).
//
// Semua angka berasal dari data nyata. Tenggat pekerjaan memakai aturan yang
// sama dengan KPI: due_date bila diisi, selain itu tenggat per jenis tugas
// pajak (lib/taxDeadlines.js → calculateTaskDeadline). Sebuah jenis tugas
// dianggap selesai bila sudah ada hasil kerja (submission) dengan task_type itu.

import { query } from '@/lib/db';
import { calculateTaskDeadline, getTaskTypeLabel, getBillingDeadline } from '@/lib/taxDeadlines';

const WORKERS = ['karyawan', 'sdm'];
const ADMINS = ['super_admin', 'owner', 'pengurus', 'sdm'];

// Tanggal kalender (YYYY-MM-DD) di WIB — server berjalan di UTC
const wibDate = (d = new Date()) => new Date(new Date(d).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
const dateKey = (d) => {
  // Tanggal dari calculateTaskDeadline dibuat di zona lokal server;
  // ambil komponen tanggalnya apa adanya.
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const daysBetween = (fromKey, toKey) => Math.round((Date.parse(toKey) - Date.parse(fromKey)) / 86400000);

async function loadJobs({ onlyUserId } = {}) {
  const params = [];
  let scope = '';
  if (onlyUserId) {
    params.push(onlyUserId);
    scope = 'AND EXISTS (SELECT 1 FROM jobdesk_assignments x WHERE x.jobdesk_id = j.id AND x.user_id = $1)';
  }
  const { rows } = await query(
    `SELECT j.id, j.title, j.status, j.due_date, j.period_month, j.period_year,
            j.task_types, j.rekap_laporan_deadline, j.updated_at, c.name AS client_name,
            COALESCE(array_agg(DISTINCT ja.user_id) FILTER (WHERE ja.user_id IS NOT NULL), '{}') AS assignee_ids,
            COALESCE(array_agg(DISTINCT s.task_type) FILTER (WHERE s.task_type IS NOT NULL), '{}') AS done_types,
            COUNT(DISTINCT s.id)::int AS submission_count
       FROM jobdesks j
       LEFT JOIN clients c ON c.id = j.client_id
       LEFT JOIN jobdesk_assignments ja ON ja.jobdesk_id = j.id
       LEFT JOIN jobdesk_submissions s ON s.jobdesk_id = j.id
      WHERE (j.status <> 'completed' OR j.updated_at > NOW() - INTERVAL '60 days') ${scope}
      GROUP BY j.id, c.name`,
    params
  );

  const today = wibDate();
  return rows.map((j) => {
    const tasks = (j.task_types || []).map((t) => {
      const dueDate = calculateTaskDeadline(t, j.period_month, j.period_year, j.rekap_laporan_deadline);
      const due = dueDate ? dateKey(dueDate) : null;
      return { type: t, label: getTaskTypeLabel(t), due, done: j.status === 'completed' || (j.done_types || []).includes(t) };
    });
    const openTaskDues = tasks.filter((t) => !t.done && t.due).map((t) => t.due).sort();
    const deadline = j.due_date ? wibDate(j.due_date) : (openTaskDues[0] || tasks.map((t) => t.due).filter(Boolean).sort()[0] || null);
    const open = j.status !== 'completed';
    return {
      id: j.id,
      title: j.title,
      status: j.status,
      client: j.client_name,
      assigneeIds: j.assignee_ids,
      submissionCount: j.submission_count,
      updatedAt: j.updated_at,
      tasks,
      deadline,
      open,
      overdue: open && !!deadline && deadline < today,
      daysLeft: deadline ? daysBetween(today, deadline) : null,
    };
  });
}

const byDeadline = (a, b) => (a.deadline || '9999') .localeCompare(b.deadline || '9999');

// Kelompokkan jenis tugas berdasar (tanggal tenggat, label): total & selesai
function upcomingTaxDeadlines(jobs, { days = 35, limit = 5 } = {}) {
  const today = wibDate();
  const groups = new Map();
  for (const j of jobs) {
    for (const t of j.tasks) {
      if (!t.due) continue;
      const d = daysBetween(today, t.due);
      if (d < 0 || d > days) continue;
      const key = `${t.due}|${t.label}`;
      const g = groups.get(key) || { date: t.due, label: t.label, total: 0, done: 0, daysLeft: d };
      g.total += 1;
      if (t.done) g.done += 1;
      groups.set(key, g);
    }
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label)).slice(0, limit);
}

const pickJob = (j) => ({
  id: j.id, title: j.title, client: j.client, status: j.status,
  deadline: j.deadline, daysLeft: j.daysLeft, overdue: j.overdue,
});

// ---------------------------------------------------------------------------

async function karyawanDashboard(user) {
  const jobs = await loadJobs({ onlyUserId: user.userId });
  const open = jobs.filter((j) => j.open).sort(byDeadline);
  const monthStart = wibDate().slice(0, 8) + '01';
  const [clients] = await Promise.all([
    query('SELECT COUNT(*)::int AS n FROM client_assignments ca JOIN clients c ON c.id = ca.client_id WHERE ca.user_id = $1 AND c.is_active = true', [user.userId]),
  ]);
  return {
    jobs: {
      open: open.length,
      overdue: open.filter((j) => j.overdue).length,
      completedThisMonth: jobs.filter((j) => !j.open && wibDate(j.updatedAt) >= monthStart).length,
      list: open.slice(0, 6).map(pickJob),
    },
    clientCount: clients.rows[0].n,
    taxDeadlines: upcomingTaxDeadlines(open, { limit: 4 }),
  };
}

async function teamToday() {
  const { rows } = await query(
    `WITH day AS (
       SELECT (date_trunc('day', NOW() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta') AS start
     )
     SELECT u.id, u.name, u.role, u.division_id, d.name AS division_name,
            MIN(ws.clock_in) AS first_in,
            BOOL_OR(ws.id IS NOT NULL AND ws.clock_out IS NULL) AS working,
            COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(ws.clock_out, NOW()) - ws.clock_in)) / 60), 0)::int AS minutes
       FROM users u
       LEFT JOIN divisions d ON d.id = u.division_id
       LEFT JOIN work_sessions ws ON ws.user_id = u.id AND ws.clock_in >= (SELECT start FROM day)
      WHERE u.is_active = true AND u.role = ANY($1)
      GROUP BY u.id, d.name
      ORDER BY u.name`,
    [WORKERS]
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, role: r.role, division: r.division_name,
    hasDivision: !!r.division_id,
    firstIn: r.first_in, working: r.working, minutes: r.minutes,
    state: r.working ? 'working' : r.first_in ? 'done' : 'absent',
  }));
}

async function adminDashboard(user) {
  const isSuper = user.role === 'super_admin';
  const seesClients = ['super_admin', 'owner', 'pengurus'].includes(user.role);

  const [jobs, team, weekAvg, sp] = await Promise.all([
    loadJobs(),
    teamToday(),
    query(
      `SELECT COALESCE(AVG(per_day), 0)::int AS minutes FROM (
         SELECT user_id, date, SUM(duration_minutes) AS per_day
           FROM work_sessions
          WHERE clock_out IS NOT NULL
            AND date >= date_trunc('week', (NOW() AT TIME ZONE 'Asia/Jakarta'))::date
          GROUP BY user_id, date) t`
    ),
    query(
      `SELECT ew.id, ew.sp_level, ew.period_month, ew.period_year, ew.created_at, u.name
         FROM employee_warnings ew JOIN users u ON u.id = ew.user_id
        WHERE ew.status = 'active' AND ew.created_at > NOW() - INTERVAL '6 months'
        ORDER BY ew.created_at DESC LIMIT 5`
    ),
  ]);

  const open = jobs.filter((j) => j.open);
  const overdue = open.filter((j) => j.overdue);

  // Per orang: pekerjaan berjalan, terlambat, selesai 30 hari terakhir
  const perUser = new Map(team.map((t) => [t.id, { open: 0, overdue: 0, done30: 0, current: null }]));
  const since30 = Date.now() - 30 * 86400000;
  for (const j of jobs) {
    for (const uid of j.assigneeIds) {
      const p = perUser.get(uid);
      if (!p) continue;
      if (j.open) {
        p.open += 1;
        if (j.overdue) p.overdue += 1;
        if (j.status === 'in_progress' && (!p.current || j.updatedAt > p.current.updatedAt)) {
          p.current = { title: j.title, client: j.client, updatedAt: j.updatedAt };
        }
      } else if (new Date(j.updatedAt).getTime() > since30) {
        p.done30 += 1;
      }
    }
  }

  const result = {
    jobs: {
      open: open.length,
      overdue: overdue.length,
      overduePeople: new Set(overdue.flatMap((j) => j.assigneeIds)).size,
      overdueList: overdue.sort(byDeadline).slice(0, 5).map(pickJob),
    },
    team: team.map((t) => {
      const p = perUser.get(t.id);
      return { ...t, open: p.open, overdue: p.overdue, done30: p.done30, current: p.current ? { title: p.current.title, client: p.current.client } : null };
    }),
    attendance: {
      present: team.filter((t) => t.state !== 'absent').length,
      total: team.length,
      weekAvgMinutes: weekAvg.rows[0].minutes,
    },
    noDivision: team.filter((t) => !t.hasDivision).length,
    activeWarnings: sp.rows.map((r) => ({ id: r.id, name: r.name, level: r.sp_level, period: `${r.period_month}/${r.period_year}` })),
  };

  if (seesClients) {
    const now = new Date();
    const prevMonth = now.getMonth() === 0 ? 12 : now.getMonth(); // 1..12, bulan lalu
    const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();

    const [sp2dk, billing, submissions] = await Promise.all([
      query(
        `SELECT n.id, n.letter_number, n.deadline, n.letter_date, c.name AS client_name,
                u.name AS handler_name, n.jobdesk_id
           FROM sp2dk_notices n
           LEFT JOIN clients c ON c.id = n.client_id
           LEFT JOIN users u ON u.id = n.handled_by
          WHERE COALESCE(n.status, 'pending') <> 'responded'
          ORDER BY n.deadline NULLS LAST LIMIT 5`
      ),
      query(
        `SELECT COALESCE(status, 'pending') AS status, COUNT(*)::int AS n
           FROM billing_records WHERE period_month = $1 AND period_year = $2
          GROUP BY 1`,
        [prevMonth, prevYear]
      ),
      query(
        `SELECT s.id, s.title AS submission_title, s.submission_type, s.created_at,
                j.id AS jobdesk_id, j.title AS jobdesk_title, c.name AS client_name, u.name AS submitter
           FROM jobdesk_submissions s
           JOIN jobdesks j ON j.id = s.jobdesk_id
           LEFT JOIN clients c ON c.id = j.client_id
           LEFT JOIN users u ON u.id = s.submitted_by
          ORDER BY s.created_at DESC LIMIT 5`
      ),
    ]);

    const counts = Object.fromEntries(billing.rows.map((r) => [r.status, r.n]));
    const today = wibDate();
    result.taxDeadlines = upcomingTaxDeadlines(jobs);
    result.sp2dk = sp2dk.rows.map((r) => ({
      id: r.id, number: r.letter_number, client: r.client_name, handler: r.handler_name,
      hasJob: !!r.jobdesk_id,
      deadline: r.deadline ? wibDate(r.deadline) : null,
      daysLeft: r.deadline ? daysBetween(today, wibDate(r.deadline)) : null,
    }));
    result.billing = {
      periodMonth: prevMonth,
      periodYear: prevYear,
      sendDeadline: dateKey(getBillingDeadline(prevMonth, prevYear)),
      // Hanya dari invoice yang sudah dibuat — tidak semua klien ditagih tiap bulan
      total: Object.values(counts).reduce((a, b) => a + b, 0),
      paid: counts.paid || 0,
      sent: counts.sent || 0,
      notSent: counts.pending || 0,
    };
    result.recentSubmissions = submissions.rows.map((r) => ({
      id: r.id, jobdeskId: r.jobdesk_id, title: r.jobdesk_title, client: r.client_name,
      submitter: r.submitter, type: r.submission_type, createdAt: r.created_at,
    }));
  }

  if (isSuper) {
    const [users, no2fa, recent] = await Promise.all([
      query(`SELECT COUNT(*) FILTER (WHERE is_active)::int AS active, COUNT(*) FILTER (WHERE NOT is_active)::int AS inactive FROM users`),
      query(
        `SELECT id, name, role FROM users
          WHERE is_active = true AND role <> 'karyawan' AND COALESCE(two_factor_enabled, false) = false
          ORDER BY name`
      ),
      query(
        `SELECT id, name, role, created_at FROM users
          WHERE created_at > NOW() - INTERVAL '30 days' ORDER BY created_at DESC LIMIT 8`
      ),
    ]);
    result.security = {
      activeUsers: users.rows[0].active,
      inactiveUsers: users.rows[0].inactive,
      adminsWithout2FA: no2fa.rows,
      recentAccounts: recent.rows.map((r) => ({ id: r.id, name: r.name, role: r.role, createdAt: r.created_at })),
    };
  }

  return result;
}

export async function buildDashboard(user) {
  if (user.role === 'karyawan') return { role: user.role, ...(await karyawanDashboard(user)) };
  if (ADMINS.includes(user.role)) return { role: user.role, ...(await adminDashboard(user)) };
  return { role: user.role };
}
