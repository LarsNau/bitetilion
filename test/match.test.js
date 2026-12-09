const test = require('node:test');
const assert = require('node:assert');
const { matchAnswer } = require('../src/match');

const A = (id, text, variants = '', tier = 0) => ({ id, text, variants, tier });

test('exact_ignores_case_and_accents', () => {
  assert.strictEqual(matchAnswer('CAFÉ', [A(1, 'cafe')], false).id, 1);
});
test('variants_match', () => {
  assert.strictEqual(matchAnswer('LOTR', [A(1, 'Lord of the Rings', 'lotr\nHerr der Ringe')], false).id, 1);
});
test('typo_matches_when_fuzzy', () => {
  assert.strictEqual(matchAnswer('Titnaic', [A(1, 'Titanic')], true).id, 1);
});
test('typo_ignored_when_fuzzy_off', () => {
  assert.strictEqual(matchAnswer('Titnaic', [A(1, 'Titanic')], false), null);
});
test('short_words_never_fuzzy', () => {
  assert.strictEqual(matchAnswer('cat', [A(1, 'car')], true), null);
});
test('empty_input_is_null', () => {
  assert.strictEqual(matchAnswer('', [A(1, 'x')], true), null);
  assert.strictEqual(matchAnswer('   ', [A(1, 'x')], true), null);
});
test('closest_wins', () => {
  const r = matchAnswer('Berlin', [A(1, 'Berlim'), A(2, 'Berlin', '', 3)], true);
  assert.strictEqual(r.id, 2);
});
