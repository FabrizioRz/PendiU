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
  const expectedBuffer = typeof expected === 'string' ? Buffer.from(expected) : null;
  const suppliedBuffer = typeof supplied === 'string' ? Buffer.from(supplied) : null;

  if (
    !expectedBuffer ||
    !suppliedBuffer ||
    expectedBuffer.length !== suppliedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, suppliedBuffer)
  ) {
    return res.status(403).json({ error: 'La solicitud no pudo validarse. Actualiza la página e inténtalo de nuevo.' });
  }

  next();
}

module.exports = { csrfToken, requireCsrf };
