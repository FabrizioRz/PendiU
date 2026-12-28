const { z } = require('zod');
const { parseId } = require('../lib/validation');

const projectIdSchema = z.union([
  z.string().regex(/^[1-9]\d{0,19}$/),
  z.number().int().positive().safe().transform(String)
]).nullable().optional();

const readingSchema = z.object({
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().max(1000).nullable().optional().refine(value => {
    if (!value) return true;
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  projectId: projectIdSchema
});

function serializeReading(row) {
  return {
    id: String(row.id),
    title: row.title,
    url: row.url,
    projectId: row.projectId === null ? null : String(row.projectId),
    tags: JSON.parse(row.tagsJson),
    isRead: Boolean(row.isRead)
  };
}

function parseFilters(query) {
  const filters = z.object({
    q: z.string().trim().max(100).optional(),
    status: z.enum(['pending', 'read']).optional(),
    projectId: z.string().regex(/^[1-9]\d{0,19}$/).optional()
  }).safeParse(query);
  return filters.success ? filters.data : null;
}

async function list(req, res) {
  const filters = parseFilters(req.query);
  if (!filters) return res.status(400).json({ error: 'Los filtros de lecturas no son válidos.' });

  const conditions = ['user_id = ?'];
  const values = [req.session.userId];
  if (filters.q) {
    conditions.push('(title LIKE ? OR tags_json LIKE ?)');
    const search = `%${filters.q.replace(/[\\%_]/g, '\\$&')}%`;
    values.push(search, search);
  }
  if (filters.status) {
    conditions.push('is_read = ?');
    values.push(filters.status === 'read' ? 1 : 0);
  }
  if (filters.projectId) {
    conditions.push('project_id = ?');
    values.push(filters.projectId);
  }

  const [rows] = await req.app.locals.db.execute(
    `SELECT id, title, url, project_id AS projectId, tags_json AS tagsJson, is_read AS isRead
     FROM app_readings WHERE ${conditions.join(' AND ')}
     ORDER BY is_read ASC, id DESC LIMIT 200`,
    values
  );
  res.json(rows.map(serializeReading));
}

async function ensureOwnedProject(db, projectId, userId) {
  if (!projectId) return true;
  const [rows] = await db.execute(
    'SELECT id FROM app_projects WHERE id = ? AND user_id = ? LIMIT 1',
    [projectId, userId]
  );
  return rows.length > 0;
}

async function create(req, res) {
  const parsed = readingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Revisa los datos de la lectura.' });

  const reading = parsed.data;
  const projectId = reading.projectId ? String(reading.projectId) : null;
  if (!(await ensureOwnedProject(req.app.locals.db, projectId, req.session.userId))) {
    return res.status(400).json({ error: 'El proyecto vinculado no está disponible.' });
  }

  const [result] = await req.app.locals.db.execute(
    `INSERT INTO app_readings (user_id, project_id, title, url, tags_json)
     VALUES (?, ?, ?, ?, ?)`,
    [req.session.userId, projectId, reading.title, reading.url || null, JSON.stringify(reading.tags)]
  );
  res.status(201).json({
    id: String(result.insertId),
    ...reading,
    projectId,
    url: reading.url || null,
    isRead: false
  });
}

async function update(req, res) {
  const id = parseId(req.params.id);
  const parsed = readingSchema.safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(400).json({ error: 'El identificador o los datos de la lectura no son válidos.' });
  }

  const reading = parsed.data;
  const projectId = reading.projectId ? String(reading.projectId) : null;
  if (!(await ensureOwnedProject(req.app.locals.db, projectId, req.session.userId))) {
    return res.status(400).json({ error: 'El proyecto vinculado no está disponible.' });
  }

  const [result] = await req.app.locals.db.execute(
    `UPDATE app_readings
     SET project_id = ?, title = ?, url = ?, tags_json = ?
     WHERE id = ? AND user_id = ?`,
    [
      projectId,
      reading.title,
      reading.url || null,
      JSON.stringify(reading.tags),
      id.data,
      req.session.userId
    ]
  );
  if (!result.affectedRows) {
    const [existing] = await req.app.locals.db.execute(
      'SELECT id FROM app_readings WHERE id = ? AND user_id = ? LIMIT 1',
      [id.data, req.session.userId]
    );
    if (!existing.length) return res.status(404).json({ error: 'No se encontró la lectura.' });
  }

  res.json({
    id: id.data,
    ...reading,
    projectId,
    url: reading.url || null
  });
}

async function setRead(req, res) {
  const id = parseId(req.params.id);
  const parsed = z.object({ isRead: z.boolean() }).safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(400).json({ error: 'El estado de lectura no es válido.' });
  }

  const [result] = await req.app.locals.db.execute(
    'UPDATE app_readings SET is_read = ? WHERE id = ? AND user_id = ?',
    [parsed.data.isRead ? 1 : 0, id.data, req.session.userId]
  );
  if (!result.affectedRows) {
    const [existing] = await req.app.locals.db.execute(
      'SELECT id FROM app_readings WHERE id = ? AND user_id = ? LIMIT 1',
      [id.data, req.session.userId]
    );
    if (!existing.length) return res.status(404).json({ error: 'No se encontró la lectura.' });
  }
  res.json({ id: id.data, isRead: parsed.data.isRead });
}

async function remove(req, res) {
  const id = parseId(req.params.id);
  if (!id.success) return res.status(400).json({ error: 'El identificador de la lectura no es válido.' });

  const [result] = await req.app.locals.db.execute(
    'DELETE FROM app_readings WHERE id = ? AND user_id = ?',
    [id.data, req.session.userId]
  );
  if (!result.affectedRows) return res.status(404).json({ error: 'No se encontró la lectura.' });
  res.status(204).end();
}

module.exports = { create, list, remove, setRead, update };
