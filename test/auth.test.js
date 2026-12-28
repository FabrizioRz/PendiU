const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const bcrypt = require('bcryptjs');
const { createApp } = require('../backend/app');
const { requireCsrf } = require('../backend/middleware/csrf');

const sessionSecret = 'test-secret-with-more-than-thirty-two-bytes';

function createDatabase({ blocked = false } = {}) {
  const calls = [];
  return {
    calls,
    async execute(sql, values) {
      calls.push({ sql, values });
      if (sql.includes('SELECT blocked_until')) {
        return [[{ blocked_until: blocked ? new Date(Date.now() + 60_000) : null }], []];
      }
      if (sql.includes('INSERT INTO app_users')) {
        return [{ insertId: 7 }, []];
      }
      if (sql.includes('SELECT id, name, email, password_hash')) {
        return [[], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  };
}

test('rejects requests without a valid CSRF token before accessing the database', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const agent = request.agent(app);

  const response = await agent
    .post('/api/auth/register')
    .send({ name: 'Ana', email: 'ana@example.test', password: 'a-secure-password' });

  assert.equal(response.status, 403);
  assert.equal(db.calls.length, 0);
});

test('rejects malformed unicode CSRF tokens without an internal error', () => {
  let statusCode;
  let responseBody;
  let nextCalled = false;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    }
  };

  requireCsrf({
    session: { csrfToken: 'a'.repeat(64) },
    get: () => '😀'.repeat(32)
  }, response, () => { nextCalled = true; });

  assert.equal(statusCode, 403);
  assert.equal(nextCalled, false);
  assert.equal(typeof responseBody.error, 'string');
});

test('registers a user, issues a signed session, and exposes only safe profile fields', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const agent = request.agent(app);

  const tokenResponse = await agent.get('/api/auth/csrf');
  const registration = await agent
    .post('/api/auth/register')
    .set('x-csrf-token', tokenResponse.body.csrfToken)
    .send({ name: ' Ana ', email: 'ANA@example.test', password: 'a-secure-password' });

  assert.equal(registration.status, 201);
  assert.deepEqual(registration.body.user, {
    id: '7',
    name: 'Ana',
    email: 'ana@example.test'
  });
  assert.equal(typeof registration.body.csrfToken, 'string');
  assert.equal(registration.body.user.password_hash, undefined);
  assert.match(registration.headers['set-cookie'].join(';'), /HttpOnly/i);

  const profile = await agent.get('/api/auth/me');
  assert.equal(profile.status, 200);
  assert.deepEqual(profile.body.user, registration.body.user);
  assert.equal(db.calls.some(call => call.values.includes('ANA@example.test')), false);
});

test('requires authentication and marks production session cookies Secure', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: true });

  const profile = await request(app).get('/api/auth/me');
  assert.equal(profile.status, 401);

  const csrf = await request(app)
    .get('/api/auth/csrf')
    .set('x-forwarded-proto', 'https');
  assert.match(csrf.headers['set-cookie'].join(';'), /Secure/i);
});

test('blocks a login bucket before checking credentials', async () => {
  const db = createDatabase({ blocked: true });
  const app = createApp({ db, sessionSecret, production: false });
  const agent = request.agent(app);
  const tokenResponse = await agent.get('/api/auth/csrf');

  const response = await agent
    .post('/api/auth/login')
    .set('x-csrf-token', tokenResponse.body.csrfToken)
    .send({ email: 'ana@example.test', password: 'wrong-password' });

  assert.equal(response.status, 429);
  assert.equal(db.calls.some(call => call.sql.includes('SELECT id, name, email, password_hash')), false);
});

test('logs in with a hashed password and creates a fresh CSRF token', async () => {
  const passwordHash = await bcrypt.hash('a-secure-password', 4);
  const calls = [];
  const db = {
    calls,
    async execute(sql) {
      calls.push(sql);
      if (sql.includes('SELECT blocked_until')) return [[], []];
      if (sql.includes('SELECT id, name, email, password_hash')) {
        return [[{ id: '12', name: 'Ana', email: 'ana@example.test', password_hash: passwordHash }], []];
      }
      return [{ affectedRows: 1 }, []];
    }
  };
  const app = createApp({ db, sessionSecret, production: false });
  const agent = request.agent(app);
  const initialToken = (await agent.get('/api/auth/csrf')).body.csrfToken;
  const response = await agent
    .post('/api/auth/login')
    .set('x-csrf-token', initialToken)
    .send({ email: 'ANA@example.test', password: 'a-secure-password' });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.id, '12');
  assert.notEqual(response.body.csrfToken, initialToken);
  assert.equal((await agent.get('/api/auth/me')).body.user.email, 'ana@example.test');
  assert.ok(calls.some(sql => sql.includes('DELETE FROM app_login_attempts')));
});

test('returns a generic login error and records a failed attempt', async () => {
  const db = createDatabase();
  const app = createApp({ db, sessionSecret, production: false });
  const agent = request.agent(app);
  const token = (await agent.get('/api/auth/csrf')).body.csrfToken;

  const response = await agent
    .post('/api/auth/login')
    .set('x-csrf-token', token)
    .send({ email: 'missing@example.test', password: 'wrong-password' });

  assert.equal(response.status, 401);
  assert.equal(response.body.error, 'El correo o la contraseña no coinciden.');
  assert.ok(db.calls.some(call => call.sql.includes('INSERT INTO app_login_attempts')));
});
