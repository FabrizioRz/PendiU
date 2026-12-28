const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp } = require('../backend/app');

const sessionSecret = 'test-secret-with-more-than-thirty-two-bytes';

function createDatabase({ ownsProject = false, projectUpdateAffected = 0 } = {}) {
  const calls = [];
  return {
    calls,
    async execute(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('INSERT INTO app_users')) return [{ insertId: 7 }, []];
      if (sql.includes('SELECT id FROM app_projects')) {
        return [ownsProject ? [{ id: values[0] }] : [], []];
      }
      if (sql.includes('SELECT id, title, course, due_date AS dueDate')) {
        return [[{
          id: '18',
          title: 'Álgebra',
          course: 'Cálculo',
          dueDate: '2026-12-30',
          priority: 'high',
          status: 'pending'
        }], []];
      }
      if (sql.includes('SELECT id, title, url, project_id AS projectId')) return [[], []];
      if (sql.includes('COALESCE(SUM(status <>')) {
        return [[{ upcoming: 13, overdue: 4 }], []];
      }
      if (sql.includes('SELECT status, COUNT(*)')) return [[{ status: 'pending', count: '2' }], []];
      if (sql.includes("DATE_FORMAT(due_date, '%Y-%m')")) return [[{ month: '2026-12', count: '3' }], []];
      if (sql.includes('COALESCE(NULLIF(course')) return [[{ course: 'Cálculo', count: '3' }], []];
      if (sql.includes('SELECT is_read AS isRead')) return [[{ isRead: 0, count: '2' }], []];
      if (sql.includes('UPDATE app_projects')) {
        return [{ affectedRows: projectUpdateAffected }, []];
      }
      if (sql.includes('UPDATE app_users SET')) return [{ affectedRows: 0 }, []];
      if (sql.includes('SELECT id FROM app_users')) return [[{ id: '7' }], []];
      return [{ insertId: 22, affectedRows: 1 }, []];
    }
  };
}

async function authenticatedAgent(app) {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf');
  const registration = await agent
    .post('/api/auth/register')
    .set('x-csrf-token', csrf.body.csrfToken)
    .send({ name: 'Ana', email: 'ana@example.test', password: 'a-secure-password' });
  assert.equal(registration.status, 201);
  return { agent, csrfToken: registration.body.csrfToken };
}

test('project search applies filters and scopes every query to the session user', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const { agent } = await authenticatedAgent(app);

  const response = await agent.get('/api/projects').query({
    q: 'Álgebra',
    course: 'Cálculo',
    status: 'pending',
    from: '2026-12-01',
    to: '2026-12-31'
  });

  assert.equal(response.status, 200);
  assert.equal(response.body[0].dueDate, '2026-12-30');
  const query = db.calls.find(call => call.sql.includes('FROM app_projects WHERE'));
  assert.match(query.sql, /user_id = \?/);
  assert.equal(query.values[0], '7');
  assert.ok(query.values.includes('Cálculo'));
});

test('project writes reject bad dates and updates cannot address another user project', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const { agent, csrfToken } = await authenticatedAgent(app);

  const invalid = await agent
    .post('/api/projects')
    .set('x-csrf-token', csrfToken)
    .send({ title: 'Trabajo', dueDate: '2026-02-31' });
  assert.equal(invalid.status, 400);

  const update = await agent
    .put('/api/projects/99')
    .set('x-csrf-token', csrfToken)
    .send({
      title: 'Trabajo',
      course: 'Cálculo',
      dueDate: '2026-12-31',
      priority: 'medium',
      status: 'pending'
    });
  assert.equal(update.status, 404);
  const updateQuery = db.calls.find(call => call.sql.includes('UPDATE app_projects'));
  assert.match(updateQuery.sql, /WHERE id = \? AND user_id = \?/);
  assert.deepEqual(updateQuery.values.slice(-2), ['99', '7']);
});

test('a reading cannot be linked to a project owned by someone else', async () => {
  const db = createDatabase({ ownsProject: false });
  const app = createApp({ db, sessionSecret, production: false });
  const { agent, csrfToken } = await authenticatedAgent(app);

  const response = await agent
    .post('/api/readings')
    .set('x-csrf-token', csrfToken)
    .send({
      title: 'Lectura',
      url: 'https://example.test/article',
      tags: ['ciencia'],
      projectId: '88'
    });

  assert.equal(response.status, 400);
  assert.equal(db.calls.some(call => call.sql.includes('INSERT INTO app_readings')), false);
  const ownershipQuery = db.calls.find(call => call.sql.includes('SELECT id FROM app_projects'));
  assert.match(ownershipQuery.sql, /id = \? AND user_id = \?/);
  assert.deepEqual(ownershipQuery.values, ['88', '7']);
});

test('creates projects and readings, updates read state, and deletes only scoped rows', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const { agent, csrfToken } = await authenticatedAgent(app);

  const project = await agent
    .post('/api/projects')
    .set('x-csrf-token', csrfToken)
    .send({
      title: 'Entrega final',
      course: 'Diseño',
      dueDate: '2026-12-31',
      priority: 'high',
      status: 'in_progress'
    });
  assert.equal(project.status, 201);
  assert.equal(project.body.course, 'Diseño');
  const projectInsert = db.calls.find(call => call.sql.includes('INSERT INTO app_projects'));
  assert.equal(projectInsert.values[0], '7');

  const reading = await agent
    .post('/api/readings')
    .set('x-csrf-token', csrfToken)
    .send({ title: 'Ensayo', tags: ['historia'], url: null });
  assert.equal(reading.status, 201);
  assert.equal(reading.body.isRead, false);

  const marked = await agent
    .patch('/api/readings/22/read')
    .set('x-csrf-token', csrfToken)
    .send({ isRead: true });
  assert.equal(marked.status, 200);
  const markQuery = db.calls.find(call => call.sql.includes('UPDATE app_readings SET is_read'));
  assert.match(markQuery.sql, /WHERE id = \? AND user_id = \?/);
  assert.deepEqual(markQuery.values, [1, '22', '7']);

  const removed = await agent
    .delete('/api/readings/22')
    .set('x-csrf-token', csrfToken);
  assert.equal(removed.status, 204);
  const deleteQuery = db.calls.find(call => call.sql.includes('DELETE FROM app_readings'));
  assert.match(deleteQuery.sql, /WHERE id = \? AND user_id = \?/);
  assert.deepEqual(deleteQuery.values, ['22', '7']);
});

test('dashboard due totals and analytics are computed only from the current user data', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const { agent } = await authenticatedAgent(app);

  const dashboard = await agent.get('/api/dashboard');
  assert.equal(dashboard.status, 200);
  assert.deepEqual(dashboard.body.dueSummary, { upcoming: 13, overdue: 4 });

  const analytics = await agent.get('/api/analytics');
  assert.equal(analytics.status, 200);
  assert.deepEqual(analytics.body.projectsByStatus, [{ status: 'pending', count: 2 }]);
  assert.deepEqual(analytics.body.deliveriesByMonth, [{ month: '2026-12', count: 3 }]);
  assert.ok(db.calls.filter(call => call.sql.includes('FROM app_')).every(call => call.values[0] === '7'));
});

test('updates a project and a reading while preserving owner scoping', async () => {
  const db = createDatabase({ projectUpdateAffected: 1 });
  const app = createApp({ db, sessionSecret, production: false });
  const { agent, csrfToken } = await authenticatedAgent(app);

  const project = await agent
    .put('/api/projects/18')
    .set('x-csrf-token', csrfToken)
    .send({
      title: 'Trabajo revisado',
      course: 'Cálculo',
      dueDate: '2026-12-30',
      priority: 'low',
      status: 'delivered'
    });
  assert.equal(project.status, 200);
  assert.equal(project.body.title, 'Trabajo revisado');
  const projectQuery = db.calls.find(call => call.sql.includes('UPDATE app_projects'));
  assert.deepEqual(projectQuery.values.slice(-2), ['18', '7']);

  const reading = await agent
    .put('/api/readings/22')
    .set('x-csrf-token', csrfToken)
    .send({ title: 'Capítulo revisado', tags: ['curso'], url: null, projectId: null });
  assert.equal(reading.status, 200);
  assert.equal(reading.body.title, 'Capítulo revisado');
  const readingQuery = db.calls.find(call => call.sql.includes('UPDATE app_readings'));
  assert.deepEqual(readingQuery.values.slice(-2), ['22', '7']);

  const removedProject = await agent
    .delete('/api/projects/18')
    .set('x-csrf-token', csrfToken);
  assert.equal(removedProject.status, 204);
  const deleteQuery = db.calls.find(call => call.sql.includes('DELETE FROM app_projects'));
  assert.deepEqual(deleteQuery.values, ['18', '7']);
});

test('accepts a profile update when the submitted values are unchanged', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const { agent, csrfToken } = await authenticatedAgent(app);

  const response = await agent
    .put('/api/profile')
    .set('x-csrf-token', csrfToken)
    .send({ name: 'Ana', email: 'ana@example.test' });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.user, {
    id: '7',
    name: 'Ana',
    email: 'ana@example.test'
  });
  const updateQuery = db.calls.find(call => call.sql.includes('UPDATE app_users SET'));
  assert.deepEqual(updateQuery.values, ['Ana', 'ana@example.test', '7']);
});
