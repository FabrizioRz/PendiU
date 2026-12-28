const { z } = require('zod');
const { serializeProject } = require('./projectController');

async function dashboard(req, res) {
  const db = req.app.locals.db;
  const userId = req.session.userId;
  const [projectTotals] = await db.execute(
    `SELECT
       COUNT(*) AS total,
       SUM(status = 'pending') AS pending,
       SUM(status = 'in_progress') AS inProgress,
       SUM(status = 'delivered') AS delivered
     FROM app_projects WHERE user_id = ?`,
    [userId]
  );
  const [readingTotals] = await db.execute(
    `SELECT
       COUNT(*) AS total,
       SUM(is_read = 0) AS pending,
       SUM(is_read = 1) AS readCount
     FROM app_readings WHERE user_id = ?`,
    [userId]
  );
  const [dueTotals] = await db.execute(
    `SELECT
       COALESCE(SUM(status <> 'delivered' AND due_date >= CURRENT_DATE
         AND due_date <= DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY)), 0) AS upcoming,
       COALESCE(SUM(status <> 'delivered' AND due_date < CURRENT_DATE), 0) AS overdue
     FROM app_projects WHERE user_id = ?`,
    [userId]
  );
  const [overdueRows] = await db.execute(
    `SELECT id, title, course, due_date AS dueDate, priority, status,
       TRUE AS overdue
     FROM app_projects
     WHERE user_id = ? AND status <> 'delivered' AND due_date < CURRENT_DATE
     ORDER BY due_date DESC, id DESC LIMIT 4`,
    [userId]
  );
  const [upcomingRows] = await db.execute(
    `SELECT id, title, course, due_date AS dueDate, priority, status,
       FALSE AS overdue
     FROM app_projects
     WHERE user_id = ? AND status <> 'delivered'
       AND due_date >= CURRENT_DATE
       AND due_date <= DATE_ADD(CURRENT_DATE, INTERVAL 7 DAY)
     ORDER BY due_date ASC, id DESC LIMIT 6`,
    [userId]
  );

  const numberOrZero = value => Number(value || 0);
  const projects = projectTotals[0] || {};
  const readings = readingTotals[0] || {};
  res.json({
    projects: {
      total: numberOrZero(projects.total),
      pending: numberOrZero(projects.pending),
      inProgress: numberOrZero(projects.inProgress),
      delivered: numberOrZero(projects.delivered)
    },
    readings: {
      total: numberOrZero(readings.total),
      pending: numberOrZero(readings.pending),
      read: numberOrZero(readings.readCount)
    },
    dueSummary: {
      upcoming: numberOrZero((dueTotals[0] || {}).upcoming),
      overdue: numberOrZero((dueTotals[0] || {}).overdue)
    },
    due: [
      ...overdueRows.map(row => ({ ...serializeProject(row), overdue: true })),
      ...upcomingRows.map(row => ({ ...serializeProject(row), overdue: false }))
    ]
  });
}

async function calendar(req, res) {
  const parsed = z.object({
    year: z.coerce.number().int().min(1970).max(2100),
    month: z.coerce.number().int().min(1).max(12)
  }).safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ error: 'El mes solicitado no es válido.' });

  const { year, month } = parsed.data;
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const endDate = new Date(Date.UTC(year, month, 1));
  const end = endDate.toISOString().slice(0, 10);
  const [rows] = await req.app.locals.db.execute(
    `SELECT id, title, course, due_date AS dueDate, priority, status
     FROM app_projects
     WHERE user_id = ? AND due_date >= ? AND due_date < ?
     ORDER BY due_date ASC, id DESC`,
    [req.session.userId, start, end]
  );
  res.json(rows.map(serializeProject));
}

async function analytics(req, res) {
  const db = req.app.locals.db;
  const userId = req.session.userId;
  const [statuses, monthly, courses, readings] = await Promise.all([
    db.execute(
      `SELECT status, COUNT(*) AS count
       FROM app_projects WHERE user_id = ? GROUP BY status`,
      [userId]
    ),
    db.execute(
      `SELECT DATE_FORMAT(due_date, '%Y-%m') AS month, COUNT(*) AS count
       FROM app_projects
       WHERE user_id = ? AND due_date >= DATE_FORMAT(DATE_SUB(CURRENT_DATE, INTERVAL 5 MONTH), '%Y-%m-01')
         AND due_date < DATE_ADD(DATE_FORMAT(CURRENT_DATE, '%Y-%m-01'), INTERVAL 1 MONTH)
       GROUP BY DATE_FORMAT(due_date, '%Y-%m') ORDER BY month`,
      [userId]
    ),
    db.execute(
      `SELECT COALESCE(NULLIF(course, ''), 'Sin curso') AS course, COUNT(*) AS count
       FROM app_projects WHERE user_id = ? GROUP BY COALESCE(NULLIF(course, ''), 'Sin curso')
       ORDER BY count DESC, course ASC LIMIT 8`,
      [userId]
    ),
    db.execute(
      `SELECT is_read AS isRead, COUNT(*) AS count
       FROM app_readings WHERE user_id = ? GROUP BY is_read`,
      [userId]
    )
  ]);
  res.json({
    projectsByStatus: statuses[0].map(row => ({ status: row.status, count: Number(row.count) })),
    deliveriesByMonth: monthly[0].map(row => ({ month: row.month, count: Number(row.count) })),
    workloadByCourse: courses[0].map(row => ({ course: row.course, count: Number(row.count) })),
    readingProgress: readings[0].map(row => ({
      status: Boolean(row.isRead) ? 'read' : 'pending',
      count: Number(row.count)
    }))
  });
}

module.exports = { analytics, calendar, dashboard };
