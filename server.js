require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');

const db = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true }
});

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.get('/api/proyectos', async (req, res) => {
  try {
    const [filas] = await db.query(
      'SELECT * FROM proyectos WHERE usuario_id = 1 ORDER BY fecha_entrega'
    );
    res.json(filas);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo consultar la base de datos' });
  }
});

app.post('/api/proyectos', async (req, res) => {
  const { titulo, curso, fecha_entrega } = req.body;
  if (!titulo || !fecha_entrega) {
    return res.status(400).json({ error: 'Faltan el título o la fecha' });
  }
  try {
    await db.query(
      'INSERT INTO proyectos (usuario_id, titulo, curso, fecha_entrega) VALUES (1, ?, ?, ?)',
      [titulo, curso || null, fecha_entrega]
    );
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar' });
  }
});

app.get('/api/lecturas', async (req, res) => {
  try {
    const [filas] = await db.query(
      'SELECT * FROM lecturas WHERE usuario_id = 1 ORDER BY leida, id DESC'
    );
    res.json(filas);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo consultar' });
  }
});

app.post('/api/lecturas', async (req, res) => {
  const { titulo, url } = req.body;
  if (!titulo || !/^https?:\/\//i.test(url || '')) {
    return res.status(400).json({ error: 'Falta el título o el enlace no es válido' });
  }
  try {
    await db.query('INSERT INTO lecturas (usuario_id, titulo, url) VALUES (1, ?, ?)', [titulo, url]);
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo guardar' });
  }
});

app.patch('/api/lecturas/:id', async (req, res) => {
  try {
    await db.query('UPDATE lecturas SET leida = NOT leida WHERE id = ? AND usuario_id = 1', [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'No se pudo actualizar' });
  }
});

app.listen(3000, () => console.log('Abre http://localhost:3000'));
