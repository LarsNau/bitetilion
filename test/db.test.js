const test = require('node:test');
const assert = require('node:assert');
const { testDb } = require('./pg');
const { get, getSettings, setSettings } = require('../src/db');

test('defaults', async () => {
  const s = await getSettings(await testDb());
  assert.strictEqual(s.questionsPerRound, 7);
  assert.strictEqual(s.secondsPerQuestion, 25);
  assert.strictEqual(s.fuzzy, true);
  assert.deepStrictEqual(s.tiers.map(t => t.points), [15, 30, 60, 85, 100]);
});

test('setSettings keeps other values', async () => {
  const db = await testDb();
  await setSettings(db, { questionsPerRound: 5 });
  const s = await getSettings(db);
  assert.strictEqual(s.questionsPerRound, 5);
  assert.strictEqual(s.secondsPerQuestion, 25);
  assert.strictEqual(s.tiers.length, 5);
});

test('deleting a question deletes its answers', async () => {
  const db = await testDb();
  const { id: q } = await get(db, 'INSERT INTO questions(text) VALUES ($1) RETURNING id', ['Q']);
  await db.query('INSERT INTO answers(question_id,text,variants,tier) VALUES ($1,$2,$3,$4)', [q, 'A', '', 0]);
  await db.query('DELETE FROM questions WHERE id=$1', [q]);
  assert.strictEqual((await get(db, 'SELECT COUNT(*)::int c FROM answers')).c, 0);
});
