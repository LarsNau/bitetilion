// Jeder Test bekommt ein eigenes Schema in der Test-Datenbank (Ersatz für SQLite :memory:)
const crypto = require('node:crypto');
const { Pool } = require('pg');
const { openDb } = require('../src/db');

const connectionString = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/postgres';

async function testDb() {
  const schema = 't_' + crypto.randomUUID().replaceAll('-', '');
  const admin = new Pool({ connectionString });
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.end();
  return openDb({ connectionString, options: `-c search_path=${schema}`, allowExitOnIdle: true });
}

module.exports = { testDb };
