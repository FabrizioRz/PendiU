const { z } = require('zod');

const profileSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(254)
});

async function update(req, res, next) {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Revisa tu nombre y correo.' });

  const userId = req.session.userId;
  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  try {
    const [result] = await req.app.locals.db.execute(
      'UPDATE app_users SET name = ?, email = ? WHERE id = ?',
      [name, email, userId]
    );
    if (!result.affectedRows) {
      const [existing] = await req.app.locals.db.execute(
        'SELECT id FROM app_users WHERE id = ? LIMIT 1',
        [userId]
      );
      if (!existing.length) return res.status(404).json({ error: 'No se encontró la cuenta.' });
    }

    req.session.user = { ...req.session.user, name, email };
    res.json({ user: req.session.user });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ error: 'Ese correo ya está asociado a otra cuenta.' });
    }
    return next(error);
  }
}

module.exports = { update };
