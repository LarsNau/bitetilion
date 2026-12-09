const { Pool } = require('pg');

const DEFAULTS = {
  questionsPerRound: 7,
  secondsPerQuestion: 25,
  fuzzy: true,
  tiers: [
    { name: 'Plankton', points: 15 },
    { name: 'Schooler', points: 30 },
    { name: 'Rare', points: 60 },
    { name: 'Deep Cut', points: 85 },
    { name: 'One in a Bitetilion', points: 100 },
  ],
};

// config: pg-Pool-Optionen, z. B. { connectionString: process.env.DATABASE_URL }
async function openDb(config) {
  const db = new Pool(config);
  await db.query(`
    CREATE TABLE IF NOT EXISTS questions (id SERIAL PRIMARY KEY, text TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS answers (
      id SERIAL PRIMARY KEY,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      text TEXT NOT NULL, variants TEXT NOT NULL DEFAULT '', tier INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS unmatched (
      id SERIAL PRIMARY KEY,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      input TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, UNIQUE(question_id, input));
    CREATE TABLE IF NOT EXISTS runs (id SERIAL PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, finished_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return db;
}

const all = async (db, sql, params) => (await db.query(sql, params)).rows;
const get = async (db, sql, params) => (await db.query(sql, params)).rows[0];

async function tx(db, fn) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

async function getSettings(db) {
  const out = { ...DEFAULTS };
  for (const { key, value } of await all(db, 'SELECT key, value FROM settings')) {
    if (key in DEFAULTS) out[key] = JSON.parse(value);
  }
  return out;
}

async function setSettings(db, partial) {
  for (const [k, v] of Object.entries(partial)) {
    if (k in DEFAULTS) await db.query('INSERT INTO settings(key,value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [k, JSON.stringify(v)]);
  }
}

module.exports = { openDb, getSettings, setSettings, all, get, tx };
