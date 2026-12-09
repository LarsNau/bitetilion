const test = require('node:test');
const assert = require('node:assert');
const { openDb, setSettings } = require('../src/db');
const { startRun, startQuestion, submitAnswer, leaderboard } = require('../src/game');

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
  const q2 = startQuestion(db, run.runId, T0 + 1500);
  r = submitAnswer(db, run.runId, ans[q2.question.text], T0 + 2000);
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

function twoQ() {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 4 }, { q: 'Q2', a: 'a2', tier: 4 }]);
  setSettings(db, { questionsPerRound: 2 });
  return db;
}
const ANS = { Q1: 'a1', Q2: 'a2' };

test('timer_starts_when_next_question_is_started_not_when_previous_is_scored', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  const r1 = submitAnswer(db, run.runId, ANS[run.question.text], T0 + 1000, { index: 0 });
  assert.strictEqual(r1.next.text, undefined); // Fragetext erst nach startQuestion
  const q = startQuestion(db, run.runId, T0 + 100_000); // Spieler las 100 s das Ergebnis
  assert.strictEqual(q.remainingMs, 25000);
  const r2 = submitAnswer(db, run.runId, ANS[q.question.text], T0 + 120_000, { index: 1 });
  assert.strictEqual(r2.result.points, 100);
});

test('answer_before_next_question_started_is_409', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  submitAnswer(db, run.runId, 'x', T0 + 1, { index: 0 });
  assert.throws(() => submitAnswer(db, run.runId, 'a1', T0 + 2, { index: 1 }), e => e.status === 409);
});

test('retry_of_same_index_returns_cached_result_without_double_scoring', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  const a = submitAnswer(db, run.runId, ANS[run.question.text], T0 + 1, { index: 0 });
  const b = submitAnswer(db, run.runId, ANS[run.question.text], T0 + 2, { index: 0 });
  assert.deepStrictEqual(b, a);
  const q = startQuestion(db, run.runId, T0 + 3);
  const c = submitAnswer(db, run.runId, ANS[q.question.text], T0 + 4, { index: 1 });
  assert.strictEqual(c.score, 200);
  assert.throws(() => submitAnswer(db, run.runId, 'a1', T0 + 5, { index: 0 }), e => e.status === 409);
});

test('startQuestion_is_idempotent', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  submitAnswer(db, run.runId, 'x', T0 + 1, { index: 0 });
  const a = startQuestion(db, run.runId, T0 + 1000);
  const b = startQuestion(db, run.runId, T0 + 6000);
  assert.strictEqual(a.question.text, b.question.text);
  assert.strictEqual(b.remainingMs, 20000);
});

test('expired_flag_scores_zero_even_if_text_matches', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  const r = submitAnswer(db, run.runId, ANS[run.question.text], T0 + 25000, { index: 0, expired: true });
  assert.strictEqual(r.result.points, 0);
  assert.strictEqual(r.result.timedOut, true);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM unmatched').get().c, 0);
});

test('deleted_question_during_run_does_not_crash', () => {
  const db = twoQ();
  const run = startRun(db, 'B', T0);
  db.prepare('DELETE FROM questions').run();
  const r = submitAnswer(db, run.runId, 'whatever', T0 + 1, { index: 0 });
  assert.strictEqual(r.result.points, 0);
});

test('unmatched_groups_case_and_punctuation_variants', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 0 }]);
  for (const t of ['Paris', 'paris', 'Paris!']) {
    const run = startRun(db, 'B', T0);
    submitAnswer(db, run.runId, t, T0 + 1, { index: 0 });
  }
  const rows = db.prepare('SELECT input,count FROM unmatched').all();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].count, 3);
});

test('punctuation_only_input_is_not_recorded', () => {
  const db = openDb(':memory:');
  seed(db, [{ q: 'Q1', a: 'a1', tier: 0 }]);
  const run = startRun(db, 'B', T0);
  submitAnswer(db, run.runId, '!!!', T0 + 1, { index: 0 });
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM unmatched').get().c, 0);
});
