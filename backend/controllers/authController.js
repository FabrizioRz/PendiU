const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { z } = require('zod');

const EMAIL_MAX_LENGTH = 254;
const PASSWORD_MAX_BYTES = 72;
const LOGIN_ATTEMPT_LIMIT = 5;
const LOGIN_WINDOW_MINUTES = 15;

const registrationSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(EMAIL_MAX_LENGTH),
  password: z.string().min(10).refine(
    value => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES,
    'La contraseña supera el tamaño permitido.'
  )
});

const loginSchema = z.object({
  email: z.string().trim().email().max(EMAIL_MAX_LENGTH),
  password: z.string().min(1).refine(
    value => Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES
  )
});

function sessionUser(row) {
  return { id: String(row.id), name: row.name, email: row.email };
}

function loginBucketKey(ip, email) {
  return crypto.createHash('sha256').update(`${ip}\0${email}`).digest('hex');
}

async function loginIsBlocked(db, bucketKey) {
  const [rows] = await db.execute(
    'SELECT blocked_until FROM app_login_attempts WHERE bucket_key = ?',
    [bucketKey]
  );
  return rows.length > 0 && rows[0].blocked_until && new Date(rows[0].blocked_until).getTime() > Date.now();
}

async function recordLoginFailure(db, bucketKey) {
  await db.execute(
    `INSERT INTO app_login_attempts (bucket_key, attempts, window_started_at, blocked_until)
     VALUES (?, 1, UTC_TIMESTAMP(), NULL)
     ON DUPLICATE KEY UPDATE
       blocked_until = CASE
         WHEN window_started_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${LOGIN_WINDOW_MINUTES} MINUTE) THEN NULL
         WHEN attempts >= ${LOGIN_ATTEMPT_LIMIT - 1} THEN DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LOGIN_WINDOW_MINUTES} MINUTE)
         ELSE blocked_until
       END,
       attempts = CASE
         WHEN window_started_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${LOGIN_WINDOW_MINUTES} MINUTE) THEN 1
         ELSE attempts + 1
       END,
       window_started_at = CASE
         WHEN window_started_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${LOGIN_WINDOW_MINUTES} MINUTE) THEN UTC_TIMESTAMP()
         ELSE window_started_at
       END`,
    [bucketKey]
  );
}

async function register(req, res, next) {
  const parsed = registrationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Revisa tu nombre, correo y contraseña. Usa al menos 10 caracteres.' });
  }

  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);

  try {
    const [result] = await req.app.locals.db.execute(
      'INSERT INTO app_users (name, email, password_hash) VALUES (?, ?, ?)',
      [name, email, passwordHash]
    );
    const user = { id: String(result.insertId), name, email };
    req.session = {
      userId: user.id,
      user,
      csrfToken: crypto.randomBytes(32).toString('hex')
    };
    return res.status(201).json({ user, csrfToken: req.session.csrfToken });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese correo.' });
    }
    return next(error);
  }
}

async function login(req, res, next) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'El correo o la contraseña no son válidos.' });
  }

  const email = parsed.data.email.toLowerCase();
  const bucketKey = loginBucketKey(req.ip || 'unknown', email);
  const db = req.app.locals.db;

  if (await loginIsBlocked(db, bucketKey)) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos antes de volver a intentarlo.' });
  }

  const [rows] = await db.execute(
    'SELECT id, name, email, password_hash FROM app_users WHERE email = ? LIMIT 1',
    [email]
  );
  const userRow = rows[0];
  const passwordMatches = userRow
    ? await bcrypt.compare(parsed.data.password, userRow.password_hash)
    : await bcrypt.compare(
      parsed.data.password,
      '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'
    );

  if (!userRow || !passwordMatches) {
    await recordLoginFailure(db, bucketKey);
    return res.status(401).json({ error: 'El correo o la contraseña no coinciden.' });
  }

  await db.execute('DELETE FROM app_login_attempts WHERE bucket_key = ?', [bucketKey]);
  const user = sessionUser(userRow);
  req.session = {
    userId: user.id,
    user,
    csrfToken: crypto.randomBytes(32).toString('hex')
  };
  return res.json({ user, csrfToken: req.session.csrfToken });
}

function currentUser(req, res) {
  const user = req.session.user;
  if (!user) {
    return res.status(401).json({ error: 'Inicia sesión para continuar.' });
  }
  res.json({ user });
}

function logout(req, res) {
  req.session = null;
  res.clearCookie('pendiu-session');
  res.clearCookie('pendiu-session.sig');
  res.status(204).end();
}

module.exports = { register, login, currentUser, logout };
