const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { openDb, getSettings, setSettings } = require('./db');
const { matchAnswer } = require('./match');
const { startRun, startQuestion, submitAnswer, leaderboard } = require('./game');

const PUBLIC = path.join(__dirname, '..', 'public');
const MAX_BODY = 100 * 1024;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const fail = (status, message) => Object.assign(new Error(message), { status });
const sha = s => crypto.createHash('sha256').update(String(s)).digest();

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [], tooBig = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) tooBig = true; else chunks.push(c); });
    req.on('end', () => {
      if (tooBig) return reject(fail(413, 'Anfrage zu groß'));
      if (!chunks.length) return resolve({});
      let v; try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return reject(fail(400, 'Ungültiges JSON')); }
      if (v === null || typeof v !== 'object' || Array.isArray(v)) return reject(fail(400, 'JSON-Objekt erwartet'));
      resolve(v);
    });
    req.on('error', reject);
  });
}

function checkQuestion(body, tierCount) {
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (text.length < 1 || text.length > 300) throw fail(400, 'Fragentext muss 1–300 Zeichen haben');
  if (!Array.isArray(body.answers) || !body.answers.length) throw fail(400, 'Mindestens eine Antwort nötig');
  const answers = body.answers.map(a => {
    const t = typeof a?.text === 'string' ? a.text.trim() : '';
    if (t.length < 1 || t.length > 100) throw fail(400, 'Antworttext muss 1–100 Zeichen haben');
    if (!Number.isInteger(a.tier) || a.tier < 0 || a.tier >= tierCount) throw fail(400, 'Ungültige Seltenheitsstufe');
    const variants = typeof a.variants === 'string' ? a.variants.slice(0, 500) : '';
    return { text: t, variants, tier: a.tier };
  });
  return { text, answers };
}

function checkSettings(db, b) {
  const out = {};
  const int = (k, min, max) => {
    if (!(k in b)) return;
    if (!Number.isInteger(b[k]) || b[k] < min || b[k] > max) throw fail(400, `${k} muss zwischen ${min} und ${max} liegen`);
    out[k] = b[k];
  };
  int('questionsPerRound', 1, 50);
  int('secondsPerQuestion', 5, 120);
  if ('fuzzy' in b) { if (typeof b.fuzzy !== 'boolean') throw fail(400, 'fuzzy muss true/false sein'); out.fuzzy = b.fuzzy; }
  if ('tiers' in b) {
    if (!Array.isArray(b.tiers) || b.tiers.length < 1 || b.tiers.length > 10) throw fail(400, 'tiers: 1–10 Stufen');
    out.tiers = b.tiers.map(t => {
      if (typeof t?.name !== 'string' || !t.name.trim() || t.name.length > 40 || !Number.isInteger(t.points) || t.points < 0 || t.points > 1000)
        throw fail(400, 'Ungültige Stufe');
      return { name: t.name.trim(), points: t.points };
    });
    const maxTier = db.prepare('SELECT MAX(tier) AS m FROM answers').get().m;
    if (maxTier !== null && maxTier >= out.tiers.length) throw fail(400, `Es gibt noch Antworten mit Stufe ${maxTier + 1}; erst diese ändern`);
  }
  return out;
}

function createServer(db, { editorPassword }) {
  const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  function saveAnswers(qid, answers) {
    db.prepare('DELETE FROM answers WHERE question_id=?').run(qid);
    const ins = db.prepare('INSERT INTO answers(question_id,text,variants,tier) VALUES (?,?,?,?)');
    for (const a of answers) ins.run(qid, a.text, a.variants, a.tier);
    const rows = db.prepare('SELECT id,text,variants,tier FROM answers WHERE question_id=?').all(qid);
    const fuzzy = getSettings(db).fuzzy;
    for (const u of db.prepare('SELECT id,input FROM unmatched WHERE question_id=?').all(qid)) {
      if (matchAnswer(u.input, rows, fuzzy)) db.prepare('DELETE FROM unmatched WHERE id=?').run(u.id);
    }
  }

  const tierCount = () => getSettings(db).tiers.length;
  const questionExists = id => db.prepare('SELECT 1 FROM questions WHERE id=?').get(id);

  const routes = [
    ['POST', /^\/api\/runs$/, async (req) => startRun(db, (await readJson(req)).name)],
    ['POST', /^\/api\/runs\/([\w-]+)\/answer$/, async (req, m) => {
      const b = await readJson(req);
      if (b.index !== undefined && !Number.isInteger(b.index)) throw fail(400, 'index muss eine ganze Zahl sein');
      return submitAnswer(db, m[1], b.text, Date.now(), { index: b.index, expired: b.expired === true });
    }],
    ['POST', /^\/api\/runs\/([\w-]+)\/next$/, async (req, m) => { req.resume(); return startQuestion(db, m[1]); }],
    ['GET', /^\/api\/leaderboard$/, async () => leaderboard(db)],
    ['GET', /^\/api\/config$/, async () => { const s = getSettings(db); return { secondsPerQuestion: s.secondsPerQuestion, tiers: s.tiers }; }],
    ['GET', /^\/api\/editor\/questions$/, async () => {
      const answers = db.prepare('SELECT id,question_id,text,variants,tier FROM answers ORDER BY id').all();
      return db.prepare('SELECT id,text FROM questions ORDER BY id').all()
        .map(q => ({ ...q, answers: answers.filter(a => a.question_id === q.id).map(({ question_id, ...a }) => ({ ...a })) }));
    }, true],
    ['POST', /^\/api\/editor\/questions$/, async (req) => {
      const q = checkQuestion(await readJson(req), tierCount());
      const id = tx(() => { const id = Number(db.prepare('INSERT INTO questions(text) VALUES (?)').run(q.text).lastInsertRowid); saveAnswers(id, q.answers); return id; });
      return { status: 201, body: { id } };
    }, true],
    ['PUT', /^\/api\/editor\/questions\/(\d+)$/, async (req, m) => {
      const id = Number(m[1]);
      if (!questionExists(id)) throw fail(404, 'Frage nicht gefunden');
      const q = checkQuestion(await readJson(req), tierCount());
      tx(() => { db.prepare('UPDATE questions SET text=? WHERE id=?').run(q.text, id); saveAnswers(id, q.answers); });
      return { ok: true };
    }, true],
    ['DELETE', /^\/api\/editor\/questions\/(\d+)$/, async (req, m) => { db.prepare('DELETE FROM questions WHERE id=?').run(Number(m[1])); return { ok: true }; }, true],
    ['GET', /^\/api\/editor\/unmatched$/, async () => db.prepare(
      'SELECT u.id, u.question_id, q.text AS question, u.input, u.count FROM unmatched u JOIN questions q ON q.id=u.question_id ORDER BY u.count DESC, u.id').all(), true],
    ['DELETE', /^\/api\/editor\/unmatched\/(\d+)$/, async (req, m) => { db.prepare('DELETE FROM unmatched WHERE id=?').run(Number(m[1])); return { ok: true }; }, true],
    ['GET', /^\/api\/editor\/settings$/, async () => getSettings(db), true],
    ['PUT', /^\/api\/editor\/settings$/, async (req) => { setSettings(db, checkSettings(db, await readJson(req))); return getSettings(db); }, true],
  ];

  function serveStatic(pathname, res) {
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { rel = null; }
    if (rel === null || rel.includes('\0')) return send(res, 404, { error: 'Nicht gefunden' });
    if (rel === '/') rel = '/index.html';
    const file = path.resolve(PUBLIC, '.' + rel);
    if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Nicht gefunden' });
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  }

  function send(res, status, body) {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://x');
      if (!pathname.startsWith('/api/')) {
        if (req.method !== 'GET') return send(res, 404, { error: 'Nicht gefunden' });
        return serveStatic(pathname, res);
      }
      for (const [method, re, handler, needsAuth] of routes) {
        const m = req.method === method && pathname.match(re);
        if (!m) continue;
        if (needsAuth && !crypto.timingSafeEqual(sha(req.headers['x-editor-password'] ?? ''), sha(editorPassword))) {
          req.resume();
          return send(res, 401, { error: 'Falsches Passwort' });
        }
        const out = await handler(req, m);
        return out && out.status ? send(res, out.status, out.body) : send(res, 200, out);
      }
      send(res, 404, { error: 'Nicht gefunden' });
    } catch (e) {
      if (!e.status) console.error(e);
      send(res, e.status || 500, { error: e.status ? e.message : 'Interner Fehler' });
    }
  });
}

module.exports = { createServer };

if (require.main === module) {
  const password = process.env.EDITOR_PASSWORD;
  if (!password) { console.error('Bitte EDITOR_PASSWORD setzen, z. B.  $env:EDITOR_PASSWORD="geheim"; npm start'); process.exit(1); }
  const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'bitetilion.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const port = Number(process.env.PORT) || 3000;
  createServer(openDb(dbPath), { editorPassword: password }).listen(port, '0.0.0.0', () => console.log(`Bitetilion läuft auf Port ${port}`));
}
