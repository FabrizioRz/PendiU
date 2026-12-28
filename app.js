const express = require('express');
const { createDatabasePool } = require('./backend/db/pool');
const { createApp } = require('./backend/app');

const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('Set SESSION_SECRET to a random value of at least 32 bytes.');
}

const db = createDatabasePool(process.env);
const app = createApp({ db, sessionSecret, expressApp: express() });

module.exports = app;
