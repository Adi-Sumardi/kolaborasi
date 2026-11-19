// Ringkasan klien untuk halaman Klien (GET /api/clients/overview) dan kalender
// kewajiban pajak per klien (GET /api/clients/:id/obligations?year=).
// Tenggat & keterlambatan memakai aturan tunggal lib/task-deadline-rule.js.

import { query } from '@/lib/db';
import { taskDeadline, taskLabel } from '@/lib/task-deadline-rule';
import { loadJobs, wibDate, dateKey } from '@/lib/work';

/** Karyawan hanya boleh melihat klien yang ditugaskan kepadanya. */
export async function canSeeClient(user, clientId) {
  if (user.role !== 'karyawan') return true;
  const r = await query('SELECT 1 FROM client_assignments WHERE client_id = $1 AND user_id = $2', [clientId, user.userId]);
  return r.rows.length > 0;
}

/** Per klien: pekerjaan berjalan/terlambat, tenggat terdekat, SP2DK & teguran aktif */
export async function clientOverview(user) {
  const jobs = await loadJobs({ onlyUserId: user.role === 'karyawan' ? user.userId : null });
  const byClient = new Map();
  for (const j of jobs) {
    if (!j.clientId || !j.open) continue;
    const c = byClient.get(j.clientId) || { open: 0, overdue: 0, nextDeadline: null, nextDays: null };
    c.open += 1;
    if (j.overdue) c.overdue += 1;
    if (j.deadline && (!c.nextDeadline || j.deadline < c.nextDeadline)) {
      c.nextDeadline = j.deadline;
      c.nextDays = j.daysLeft;
    }
    byClient.set(j.clientId, c);
  }

  // PIC nyata = orang yang mengerjakan pekerjaan klien (tabel client_assignments
  // di produksi kosong — penugasan selama ini lewat jobdesk). Terbaru dulu.
  const picRows = await query(
    `SELECT j.client_id, u.id, u.name, MAX(j.created_at) AS last
       FROM jobdesks j
       JOIN jobdesk_assignments ja ON ja.jobdesk_id = j.id
       JOIN users u ON u.id = ja.user_id AND u.is_active = true
      WHERE j.client_id IS NOT NULL
      GROUP BY j.client_id, u.id, u.name
      ORDER BY last DESC`
  );

  const [sp2dk, teguran] = await Promise.all([
    query(`SELECT client_id, COUNT(*)::int AS n, MIN(deadline) AS nearest
             FROM sp2dk_notices WHERE COALESCE(status, 'pending') <> 'responded' AND client_id IS NOT NULL
            GROUP BY client_id`),
    query(`SELECT client_id, COUNT(*)::int AS n
             FROM warning_letters WHERE letter_date > NOW() - INTERVAL '12 months' AND client_id IS NOT NULL
            GROUP BY client_id`),
  ]);

  const out = {};
  for (const [id, v] of byClient) out[id] = { ...v };
  for (const r of sp2dk.rows) {
    out[r.client_id] = { ...(out[r.client_id] || { open: 0, overdue: 0 }), sp2dk: r.n, sp2dkDeadline: r.nearest ? wibDate(r.nearest) : null };
  }
  for (const r of teguran.rows) {
    out[r.client_id] = { ...(out[r.client_id] || { open: 0, overdue: 0 }), teguran: r.n };
  }
  for (const r of picRows.rows) {
    const o = (out[r.client_id] ||= { open: 0, overdue: 0 });
    (o.jobPics ||= []).push({ userId: r.id, userName: r.name });
  }
  return { byClient: out };
}

/**
 * Kalender kewajiban satu tahun: baris = jenis tugas, kolom = bulan periode.
 * Status sel: done | late (dikirim terlambat) | open (belum, tenggat belum lewat)
 *             | overdue (belum, tenggat lewat) | none (tidak ada pekerjaan)
 */
export async function clientObligations(clientId, year) {
  const { rows } = await query(
    `SELECT j.id, j.title, j.status, j.period_month, j.task_types, j.rekap_laporan_deadline,
            COALESCE((SELECT json_agg(json_build_object('t', s.task_type, 'late', s.is_late))
                        FROM jobdesk_submissions s
                       WHERE s.jobdesk_id = j.id AND s.task_type IS NOT NULL), '[]') AS subs
       FROM jobdesks j
      WHERE j.client_id = $1 AND j.period_year = $2 AND j.period_month IS NOT NULL
      ORDER BY j.created_at`,
    [clientId, year]
  );

  const today = wibDate();
  const cells = {}; // cells[taskType][month] = { status, jobId, due }
  for (const j of rows) {
    for (const t of j.task_types || []) {
      const d = taskDeadline(t, j.period_month, year, j.rekap_laporan_deadline);
      const due = d ? dateKey(d) : null;
      const subs = j.subs.filter((s) => s.t === t);
      let status;
      if (subs.length) status = subs.some((s) => !s.late) ? 'done' : 'late';
      else if (j.status === 'completed') status = 'done';
      else status = due && due < today ? 'overdue' : 'open';
      (cells[t] ||= {})[j.period_month] = { status, jobId: j.id, due };
    }
  }

  const ORDER = ['pph_21', 'pph_unifikasi', 'pph_25', 'pph_05', 'ppn', 'pph_badan', 'billing_klien', 'rekap_laporan', 'laporan_tahunan'];
  const types = Object.keys(cells).sort((a, b) => (ORDER.indexOf(a) + 99) % 99 - (ORDER.indexOf(b) + 99) % 99);
  return {
    year,
    rows: types.map((t) => ({ type: t, label: taskLabel(t), months: cells[t] })),
  };
}
