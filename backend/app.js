const path = require('node:path');
const express = require('express');
const cookieSession = require('cookie-session');
const helmet = require('helmet');
const { csrfToken, requireCsrf } = require('./middleware/csrf');
const { requireAuth } = require('./middleware/requireAuth');
const authController = require('./controllers/authController');
const apiRoutes = require('./routes/api');

function createApp({ db, sessionSecret, production = process.env.NODE_ENV === 'production', expressApp }) {
  if (!db || typeof db.execute !== 'function') {
    throw new Error('A database connection is required');
  }
  if (typeof sessionSecret !== 'string' || Buffer.byteLength(sessionSecret) < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes');
  }

  const app = expressApp || express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.locals.db = db;

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net']
      }
    },
    crossOriginEmbedderPolicy: false
  }));
  app.use(express.json({ limit: '32kb', strict: true }));
  app.use(cookieSession({
    name: 'pendiu-session',
    keys: [sessionSecret],
    maxAge: 7 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    secure: production,
    sameSite: 'lax',
    path: '/',
    overwrite: true
  }));

  app.get('/api/auth/csrf', csrfToken);
  app.post('/api/auth/register', requireCsrf, authController.register);
  app.post('/api/auth/login', requireCsrf, authController.login);
  app.get('/api/auth/me', requireAuth, authController.currentUser);
  app.post('/api/auth/logout', requireAuth, requireCsrf, authController.logout);
  app.use('/api', apiRoutes);

  app.use(express.static(path.join(__dirname, '..', 'public'), {
    index: 'index.html',
    etag: true,
    maxAge: production ? '1h' : 0
  }));

  app.use((req, res) => {
    res.status(404).json({ error: 'No se encontró el recurso solicitado.' });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500;
    console.error('Request failed', {
      method: req.method,
      path: req.path,
      code: error.code || 'INTERNAL_ERROR'
    });
    res.status(status).json({
      error: status < 500 ? 'La solicitud no es válida.' : 'Ocurrió un error interno. Inténtalo más tarde.'
    });
  });

  return app;
}

module.exports = { createApp };
