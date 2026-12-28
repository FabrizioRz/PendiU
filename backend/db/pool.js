const mysql = require('mysql2/promise');

function createDatabasePool(env = process.env) {
  const required = ['DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'];
  const missing = required.filter(name => !env[name]);

  if (missing.length) {
    throw new Error(`Missing database configuration: ${missing.join(', ')}`);
  }

  const port = Number(env.DB_PORT || 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT must be a valid TCP port');
  }

  return mysql.createPool({
    host: env.DB_HOST,
    port,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    connectTimeout: 10000,
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
    ssl: {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: true
    }
  });
}

module.exports = { createDatabasePool };
