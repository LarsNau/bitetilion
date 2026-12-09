function normalize(s) {
  return String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Levenshtein plus Vertauschung benachbarter Buchstaben (kostet 1, häufigster Tippfehler)
function levenshtein(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function maxTypos(len) { return len <= 4 ? 0 : len <= 8 ? 1 : 2; }

function matchAnswer(input, answers, fuzzy) {
  const n = normalize(input);
  if (!n) return null;
  let best = null, bestDist = Infinity;
  for (const a of answers) {
    const forms = [a.text, ...(a.variants || '').split('\n')].map(normalize).filter(Boolean);
    for (const f of forms) {
      const d = f === n ? 0 : fuzzy ? levenshtein(n, f) : Infinity;
      const ok = d === 0 || (fuzzy && d <= maxTypos(Math.min(n.length, f.length)));
      if (ok && d < bestDist) { best = a; bestDist = d; }
    }
  }
  return best;
}

module.exports = { normalize, matchAnswer };
