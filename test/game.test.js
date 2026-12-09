const test = require('node:test');
const assert = require('node:assert');
const { openDb, setSettings } = require('../src/db');
const { startRun, submitAnswer, leaderboard } = require('../src/game');

function seed(db, items) { // items: [{q, a, tier}]
  const ids = {};
  for (const { q, a, tier } of items) {
    const id = Number(db.prepare('INSERT INTO questions(text) VALUES (?)').run(q).lastInsertRowid);
    if (a) db.prepare('INSERT INTO answers(question_id,text,variants,tier) VALUES (?,?,?,?)').run(id, a, '', tier);
    ids[q] = id;
  }
  return ids;
}
const T0 = 1_000_000;

test('full_run_scores_by_tier', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }, { q: 'Q2', a: 'a2', tier: 0 }]);
  setSettings(db, { questionsPerRound: 2 });
  const run = startRun(db, 'Anna', T0);
  assert.strictEqual(run.total, 2);
  const ans = { Q1: 'a1', Q2: 'a2' };
  let r = submitAnswer(db, run.runId, ans[run.question.text], T0 + 1000);
  assert.strictEqual(r.done, false);
  r = submitAnswer(db, run.runId, ans[r.next.text], T0 + 2000);
  assert.strictEqual(r.done, true);
  assert.strictEqual(r.score, 115);
  assert.strictEqual(r.next, null);
  assert.deepStrictEqual(leaderboard(db).map(r => ({ ...r })), [{ name: 'Anna', score: 115 }]);
});

test('unknown_answer_scores_zero_and_is_recorded', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }]);
  const run = startRun(db, 'B', T0);
  const r = submitAnswer(db, run.runId, 'nope', T0 + 1);
  assert.strictEqual(r.result.points, 0);
  assert.strictEqual(r.result.matchedText, null);
  const row = db.prepare('SELECT input,count FROM unmatched').get();
  assert.strictEqual(row.input, 'nope');
  assert.strictEqual(row.count, 1);
});

test('empty_answer_scores_zero_without_crash', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }]);
  const run = startRun(db, 'B', T0);
  const r = submitAnswer(db, run.runId, '   ', T0 + 1);
  assert.strictEqual(r.result.points, 0);
  assert.strictEqual(r.done, true);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM unmatched').get().c, 0);
});

test('late_answer_scores_zero_even_if_correct', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }]);
  const run = startRun(db, 'B', T0);
  const r = submitAnswer(db, run.runId, 'a1', T0 + 25000 + 1500 + 1);
  assert.strictEqual(r.result.points, 0);
  assert.strictEqual(r.result.timedOut, true);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM unmatched').get().c, 0);
});

test('double_submit_after_done_is_409', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }]);
  const run = startRun(db, 'B', T0);
  submitAnswer(db, run.runId, 'a1', T0 + 1);
  assert.throws(() => submitAnswer(db, run.runId, 'a1', T0 + 2), e => e.status === 409);
  assert.strictEqual(leaderboard(db).length, 1);
});

test('fewer_questions_than_rounds_uses_available', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 0 }, { q: 'Q2', a: 'a2', tier: 0 }]);
  assert.strictEqual(startRun(db, 'B', T0).total, 2);
});

test('no_usable_questions_is_409', () => {
  const db = openDb(':memory:');
  assert.throws(() => startRun(db, 'B', T0), e => e.status === 409 && /Keine Fragen/.test(e.message));
});

test('questions_without_answers_are_skipped', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 0 }, { q: 'Q2' }]);
  const run = startRun(db, 'B', T0);
  assert.strictEqual(run.total, 1);
  assert.strictEqual(run.question.text, 'Q1');
});

test('name_is_trimmed_and_defaulted', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 0 }]);
  let run = startRun(db, '   ', T0);
  submitAnswer(db, run.runId, 'a1', T0 + 1);
  run = startRun(db, 'x'.repeat(50), T0);
  submitAnswer(db, run.runId, 'a1', T0 + 1);
  const names = leaderboard(db).map(r => r.name);
  assert.ok(names.includes('Anonym'));
  assert.ok(names.includes('x'.repeat(20)));
});

test('leaderboard_sorted_desc', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }]);
  for (const [n, ans] of [['low', 'bad'], ['high', 'a1']]) {
    const run = startRun(db, n, T0);
    submitAnswer(db, run.runId, ans, T0 + 1);
  }
  assert.deepStrictEqual(leaderboard(db).map(r => r.name), ['high', 'low']);
});
