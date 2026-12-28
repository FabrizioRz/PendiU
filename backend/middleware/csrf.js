const crypto = require('node:crypto');

function csrfToken(req, res) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }
  res.json({ csrfToken: req.session.csrfToken });
}

function requireCsrf(req, res, next) {
  const expected = req.session && req.session.csrfToken;
  const supplied = req.get('x-csrf-token');

  if (
    typeof expected !== 'string' ||
    typeof supplied !== 'string' ||
    expected.length !== supplied.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  ) {
    return res.status(403).json({ error: 'La solicitud no pudo validarse. Actualiza la página e inténtalo de nuevo.' });
  }

  next();
}

module.exports = { csrfToken, requireCsrf };
