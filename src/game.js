const crypto = require('node:crypto');
const { getSettings } = require('./db');
const { matchAnswer } = require('./match');

const GRACE_MS = 1500; // Latenz-Toleranz zusätzlich zur Frist
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const runs = new Map();

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function startRun(db, name, now = Date.now()) {
  for (const [id, r] of runs) if (now - r.created > MAX_AGE_MS) runs.delete(id);
  const s = getSettings(db);
  const usable = db.prepare('SELECT id, text FROM questions WHERE id IN (SELECT question_id FROM answers)').all();
  if (!usable.length) throw httpError(409, 'Keine Fragen vorhanden');
  const questions = shuffle(usable).slice(0, Math.min(s.questionsPerRound, usable.length));
  const runId = crypto.randomUUID();
  const run = {
    name: String(name ?? '').trim().slice(0, 20) || 'Anonym',
    questions, idx: 0, score: 0, done: false, created: now,
    deadline: now + s.secondsPerQuestion * 1000 + GRACE_MS,
  };
  runs.set(runId, run);
  return {
    runId, total: questions.length, seconds: s.secondsPerQuestion,
    question: { index: 0, text: questions[0].text },
    remainingMs: s.secondsPerQuestion * 1000,
  };
}

function submitAnswer(db, runId, text, now = Date.now()) {
  const run = runs.get(runId);
  if (!run) throw httpError(404, 'Runde nicht gefunden');
  if (run.done) throw httpError(409, 'Runde ist bereits beendet');
  const s = getSettings(db);
  const q = run.questions[run.idx];
  const input = String(text ?? '').trim().slice(0, 100);
  const timedOut = now > run.deadline;
  let points = 0, tierName = null, matchedText = null;
  if (!timedOut && input) {
    const answers = db.prepare('SELECT id, text, variants, tier FROM answers WHERE question_id = ?').all(q.id);
    const hit = matchAnswer(input, answers, s.fuzzy);
    if (hit) {
      const tier = s.tiers[hit.tier];
      points = tier ? tier.points : 0;
      tierName = tier ? tier.name : null;
      matchedText = hit.text;
    } else {
      db.prepare('INSERT INTO unmatched(question_id, input, count) VALUES (?,?,1) ON CONFLICT(question_id, input) DO UPDATE SET count = count + 1').run(q.id, input);
    }
  }
  run.score += points;
  run.idx++;
  const result = { points, tierName, matchedText, timedOut };
  if (run.idx >= run.questions.length) {
    run.done = true;
    db.prepare('INSERT INTO runs(name, score, finished_at) VALUES (?,?,?)').run(run.name, run.score, new Date(now).toISOString());
    return { result, score: run.score, done: true, next: null, remainingMs: null };
  }
  run.deadline = now + s.secondsPerQuestion * 1000 + GRACE_MS;
  return {
    result, score: run.score, done: false,
    next: { index: run.idx, text: run.questions[run.idx].text },
    remainingMs: s.secondsPerQuestion * 1000,
  };
}

function leaderboard(db, limit = 10) {
  return db.prepare('SELECT name, score FROM runs ORDER BY score DESC, id ASC LIMIT ?').all(limit);
}

module.exports = { startRun, submitAnswer, leaderboard };
