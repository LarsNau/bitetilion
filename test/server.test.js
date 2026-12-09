const test = require('node:test');
const assert = require('node:assert');
const { testDb } = require('./pg');
const { createServer } = require('../src/server');

async function setup() {
  const db = await testDb();
  const server = createServer(db, { editorPassword: 'pw' });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  };
  const ed = (m, p, b) => api(m, p, b, { 'x-editor-password': 'pw' });
  return { db, server, api, ed, close: () => { server.close(); db.end(); } };
}
const Q = { text: 'Hauptstadt?', answers: [{ text: 'Berlin', variants: 'berlin city', tier: 3 }] };

test('editor_requires_password', async () => {
  const t = await setup();
  assert.strictEqual((await t.api('GET', '/api/editor/questions')).status, 401);
  assert.strictEqual((await t.api('GET', '/api/editor/questions', undefined, { 'x-editor-password': 'bad' })).status, 401);
  assert.strictEqual((await t.ed('GET', '/api/editor/questions')).status, 200);
  t.close();
});

test('create_question_then_play_full_run_over_http', async () => {
  const t = await setup();
  assert.strictEqual((await t.ed('POST', '/api/editor/questions', Q)).status, 201);
  const start = (await t.api('POST', '/api/runs', { name: 'Anna' })).json;
  assert.strictEqual(start.total, 1);
  assert.strictEqual(start.question.text, 'Hauptstadt?');
  const r = (await t.api('POST', `/api/runs/${start.runId}/answer`, { text: 'Berlin' })).json;
  assert.strictEqual(r.result.points, 85);
  assert.strictEqual(r.done, true);
  assert.strictEqual((await t.api('POST', `/api/runs/${start.runId}/answer`, { text: 'Berlin' })).status, 409);
  const lb = (await t.api('GET', '/api/leaderboard')).json;
  assert.deepStrictEqual(lb, [{ name: 'Anna', score: 85 }]);
  t.close();
});

test('put_question_replaces_answers_and_clears_matching_unmatched', async () => {
  const t = await setup();
  const id = (await t.ed('POST', '/api/editor/questions', Q)).json.id;
  const start = (await t.api('POST', '/api/runs', { name: 'A' })).json;
  await t.api('POST', `/api/runs/${start.runId}/answer`, { text: 'Hamburg' });
  assert.strictEqual((await t.ed('GET', '/api/editor/unmatched')).json.length, 1);
  const put = await t.ed('PUT', `/api/editor/questions/${id}`, { text: 'Q2', answers: [{ text: 'Hamburg', variants: '', tier: 0 }] });
  assert.strictEqual(put.status, 200);
  const one = (await t.ed('GET', `/api/editor/questions/${id}`)).json;
  assert.strictEqual(one.text, 'Q2');
  assert.strictEqual(one.answers.length, 1);
  assert.strictEqual(one.answers[0].text, 'Hamburg');
  assert.strictEqual((await t.ed('GET', '/api/editor/unmatched')).json.length, 0);
  t.close();
});

test('question_list_does_not_expose_answers', async () => {
  const t = await setup();
  const id = (await t.ed('POST', '/api/editor/questions', Q)).json.id;
  const res = await t.ed('GET', '/api/editor/questions');
  assert.deepStrictEqual(res.json, [{ id, text: 'Hauptstadt?', answerCount: 1 }]);
  assert.ok(!res.text.includes('Berlin'));
  assert.strictEqual((await t.ed('GET', `/api/editor/questions/${id}`)).json.answers[0].text, 'Berlin');
  assert.strictEqual((await t.ed('GET', '/api/editor/questions/99999')).status, 404);
  assert.strictEqual((await t.api('GET', `/api/editor/questions/${id}`)).status, 401);
  t.close();
});

test('invalid_tier_is_400', async () => {
  const t = await setup();
  const bad = { text: 'Q', answers: [{ text: 'a', variants: '', tier: 9 }] };
  assert.strictEqual((await t.ed('POST', '/api/editor/questions', bad)).status, 400);
  assert.strictEqual((await t.ed('POST', '/api/editor/questions', { text: '', answers: [] })).status, 400);
  t.close();
});

test('oversized_body_is_413', async () => {
  const t = await setup();
  const r = await t.api('POST', '/api/runs', JSON.stringify({ name: 'x'.repeat(200_000) }));
  assert.strictEqual(r.status, 413);
  t.close();
});

test('static_path_traversal_blocked', async () => {
  const t = await setup();
  const r = await fetch(t.server ? `http://127.0.0.1:${t.server.address().port}/..%2fsrc%2fdb.js` : '');
  assert.strictEqual(r.status, 404);
  const r2 = await fetch(`http://127.0.0.1:${t.server.address().port}/../src/db.js`);
  assert.strictEqual(r2.status, 404);
  t.close();
});

test('start_run_without_questions_is_409', async () => {
  const t = await setup();
  assert.strictEqual((await t.api('POST', '/api/runs', { name: 'A' })).status, 409);
  t.close();
});

test('settings_roundtrip_and_validation', async () => {
  const t = await setup();
  assert.strictEqual((await t.ed('PUT', '/api/editor/settings', { questionsPerRound: 0 })).status, 400);
  assert.strictEqual((await t.ed('PUT', '/api/editor/settings', { questionsPerRound: 3 })).status, 200);
  assert.strictEqual((await t.ed('GET', '/api/editor/settings')).json.questionsPerRound, 3);
  t.close();
});

test('bad_json_is_400', async () => {
  const t = await setup();
  assert.strictEqual((await t.api('POST', '/api/runs', '{nope')).status, 400);
  t.close();
});

test('next_route_starts_next_question', async () => {
  const t = await setup();
  for (const x of ['A', 'B']) await t.ed('POST', '/api/editor/questions', { text: x, answers: [{ text: 'a', variants: '', tier: 0 }] });
  await t.ed('PUT', '/api/editor/settings', { questionsPerRound: 2 });
  const start = (await t.api('POST', '/api/runs', { name: 'A' })).json;
  const r = (await t.api('POST', `/api/runs/${start.runId}/answer`, { text: 'a', index: 0 })).json;
  assert.strictEqual(r.done, false);
  const n = await t.api('POST', `/api/runs/${start.runId}/next`);
  assert.strictEqual(n.status, 200);
  assert.strictEqual(n.json.question.index, 1);
  t.close();
});

test('shrinking_tiers_below_used_tier_is_400', async () => {
  const t = await setup();
  await t.ed('POST', '/api/editor/questions', { text: 'Q', answers: [{ text: 'a', variants: '', tier: 4 }] });
  const tiers = [{ name: 'a', points: 1 }, { name: 'b', points: 2 }, { name: 'c', points: 3 }];
  assert.strictEqual((await t.ed('PUT', '/api/editor/settings', { tiers })).status, 400);
  t.close();
});

test('non_object_json_body_is_400', async () => {
  const t = await setup();
  for (const b of ['null', '[]', '"x"', '5']) assert.strictEqual((await t.api('POST', '/api/runs', b)).status, 400, b);
  assert.strictEqual((await t.ed('PUT', '/api/editor/settings', 'null')).status, 400);
  t.close();
});

test('question_without_answers_is_400', async () => {
  const t = await setup();
  assert.strictEqual((await t.ed('POST', '/api/editor/questions', { text: 'Q', answers: [] })).status, 400);
  t.close();
});
