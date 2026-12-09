const test = require('node:test');
const assert = require('node:assert');
const { openDb, getSettings, setSettings } = require('../src/db');

test('defaults', () => {
  const s = getSettings(openDb(':memory:'));
  assert.strictEqual(s.questionsPerRound, 7);
  assert.strictEqual(s.secondsPerQuestion, 25);
  assert.strictEqual(s.fuzzy, true);
  assert.deepStrictEqual(s.tiers.map(t => t.points), [15, 30, 60, 85, 100]);
});

test('setSettings keeps other values', () => {
  const db = openDb(':memory:');
  setSettings(db, { questionsPerRound: 5 });
  const s = getSettings(db);
  assert.strictEqual(s.questionsPerRound, 5);
  assert.strictEqual(s.secondsPerQuestion, 25);
  assert.strictEqual(s.tiers.length, 5);
});

test('deleting a question deletes its answers', () => {
  const db = openDb(':memory:');
  const { lastInsertRowid: q } = db.prepare('INSERT INTO questions(text) VALUES (?)').run('Q');
  db.prepare("INSERT INTO answers(question_id,text,variants,tier) VALUES (?,?,?,?)").run(q, 'A', '', 0);
  db.prepare('DELETE FROM questions WHERE id=?').run(q);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM answers').get().c, 0);
});
