const { DatabaseSync } = require('node:sqlite');

const DEFAULTS = {
  questionsPerRound: 7,
  secondsPerQuestion: 25,
  fuzzy: true,
  tiers: [
    { name: 'Plankton', points: 15 },
    { name: 'Schooler', points: 30 },
    { name: 'Rare', points: 60 },
    { name: 'Deep Cut', points: 85 },
    { name: 'One in a Krillion', points: 100 },
  ],
};

function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY, text TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS answers (
      id INTEGER PRIMARY KEY,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      text TEXT NOT NULL, variants TEXT NOT NULL DEFAULT '', tier INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS unmatched (
      id INTEGER PRIMARY KEY,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      input TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, UNIQUE(question_id, input));
    CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, name TEXT NOT NULL, score INTEGER NOT NULL, finished_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  return db;
}

function getSettings(db) {
  const out = { ...DEFAULTS };
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    if (key in DEFAULTS) out[key] = JSON.parse(value);
  }
  return out;
}

function setSettings(db, partial) {
  const up = db.prepare('INSERT INTO settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value');
  for (const [k, v] of Object.entries(partial)) if (k in DEFAULTS) up.run(k, JSON.stringify(v));
}

module.exports = { openDb, getSettings, setSettings };
