const { z } = require('zod');
const { dateSchema, normalizeDate, parseId } = require('../lib/validation');

const projectSchema = z.object({
  title: z.string().trim().min(1).max(150),
  course: z.string().trim().max(80).nullable().optional(),
  dueDate: dateSchema,
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  status: z.enum(['pending', 'in_progress', 'delivered']).default('pending')
});

function serializeProject(row) {
  return {
    id: String(row.id),
    title: row.title,
    course: row.course,
    dueDate: normalizeDate(row.dueDate),
    priority: row.priority,
    status: row.status
  };
}

function parseFilters(query) {
  const filters = z.object({
    q: z.string().trim().max(100).optional(),
    course: z.string().trim().max(80).optional(),
    status: z.enum(['pending', 'in_progress', 'delivered']).optional(),
    from: dateSchema.optional(),
    to: dateSchema.optional()
  }).safeParse(query);

  if (!filters.success || (filters.data.from && filters.data.to && filters.data.from > filters.data.to)) {
    return null;
  }
  return filters.data;
}

async function list(req, res) {
  const filters = parseFilters(req.query);
  if (!filters) return res.status(400).json({ error: 'Los filtros de búsqueda no son válidos.' });

  const conditions = ['user_id = ?'];
  const values = [req.session.userId];
  if (filters.q) {
    conditions.push('title LIKE ?');
    values.push(`%${filters.q.replace(/[\\%_]/g, '\\$&')}%`);
  }
  if (filters.course) {
    conditions.push('course = ?');
    values.push(filters.course);
  }
  if (filters.status) {
    conditions.push('status = ?');
    values.push(filters.status);
  }
  if (filters.from) {
    conditions.push('due_date >= ?');
    values.push(filters.from);
  }
  if (filters.to) {
    conditions.push('due_date <= ?');
    values.push(filters.to);
  }

  const [rows] = await req.app.locals.db.execute(
    `SELECT id, title, course, due_date AS dueDate, priority, status
     FROM app_projects WHERE ${conditions.join(' AND ')}
     ORDER BY due_date ASC, id DESC LIMIT 200`,
    values
  );
  res.json(rows.map(serializeProject));
}

async function create(req, res) {
  const parsed = projectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Revisa los datos del proyecto.' });

  const project = parsed.data;
  const course = project.course || null;
  const [result] = await req.app.locals.db.execute(
    `INSERT INTO app_projects (user_id, title, course, due_date, priority, status)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [req.session.userId, project.title, course, project.dueDate, project.priority, project.status]
  );
  res.status(201).json({
    id: String(result.insertId),
    ...project,
    course
  });
}

async function update(req, res) {
  const id = parseId(req.params.id);
  const parsed = projectSchema.safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(400).json({ error: 'El identificador o los datos del proyecto no son válidos.' });
  }

  const project = parsed.data;
  const [result] = await req.app.locals.db.execute(
    `UPDATE app_projects
     SET title = ?, course = ?, due_date = ?, priority = ?, status = ?
     WHERE id = ? AND user_id = ?`,
    [
      project.title,
      project.course || null,
      project.dueDate,
      project.priority,
      project.status,
      id.data,
      req.session.userId
    ]
  );
  if (!result.affectedRows) {
    const [existing] = await req.app.locals.db.execute(
      'SELECT id FROM app_projects WHERE id = ? AND user_id = ? LIMIT 1',
      [id.data, req.session.userId]
    );
    if (!existing.length) return res.status(404).json({ error: 'No se encontró el proyecto.' });
  }

  res.json({ id: id.data, ...project, course: project.course || null });
}

async function remove(req, res) {
  const id = parseId(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'El identificador del proyecto no es válido.' });

  const [result] = await req.app.locals.db.execute(
    'DELETE FROM app_projects WHERE id = ? AND user_id = ?',
    [id.data, req.session.userId]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'No se encontró el proyecto.' });
  res.status(204).end();
}

module.exports = { create, list, remove, serializeProject, update };
