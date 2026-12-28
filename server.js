require('dotenv').config();
const { createDatabasePool } = require('./backend/db/pool');
const { createApp } = require('./backend/app');

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('Set SESSION_SECRET to a random value of at least 32 bytes.');
}

const db = createDatabasePool(process.env);
const app = createApp({ db, sessionSecret });

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`PendiU listening on port ${port}`));
}

module.exports = { app, db };
