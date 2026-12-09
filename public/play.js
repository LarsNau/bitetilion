const $ = id => document.getElementById(id);
const panels = ['start', 'question', 'result', 'end'];
const show = name => panels.forEach(p => { $(p).hidden = p !== name; });
const setError = msg => { $('error').textContent = msg || ''; };

let run = null, curIndex = 0, deadline = 0, timer = null, busy = false, pending = null, score = 0;

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch { throw new Error('Server nicht erreichbar'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Fehler ' + res.status);
  return data;
}

async function showStart() {
  setError('');
  show('start');
  $('name').value = localStorage.getItem('name') || '';
  try {
    const rows = await api('GET', '/api/leaderboard');
    $('board').replaceChildren(...rows.map(r => { const li = document.createElement('li'); li.textContent = `${r.name} – ${r.score}`; return li; }));
  } catch (e) { setError(e.message); }
}

function showQuestion(index, text, remainingMs) {
  setError('');
  curIndex = index;
  $('progress').textContent = `Frage ${index + 1} / ${run.total} · ${score} Punkte`;
  $('qtext').textContent = text;
  $('answer').value = '';
  show('question');
  $('answer').focus();
  busy = false;
  deadline = Date.now() + remainingMs;
  clearInterval(timer);
  timer = setInterval(tick, 100);
  tick();
}

function tick() {
  const left = Math.max(0, deadline - Date.now());
  $('barfill').style.width = (left / (run.seconds * 1000) * 100) + '%';
  $('secs').textContent = Math.ceil(left / 1000) + ' s';
  if (left === 0) send(true);
}

async function send(expired = false) {
  if (busy) return;
  busy = true;
  clearInterval(timer);
  try {
    const r = await api('POST', `/api/runs/${run.runId}/answer`, { text: expired ? '' : $('answer').value, index: curIndex, expired });
    busy = false;
    score = r.score;
    pending = r;
    $('rtext').textContent = r.result.timedOut ? 'Zeit abgelaufen' : r.result.matchedText ? r.result.matchedText + (r.result.tierName ? ' – ' + r.result.tierName : '') : 'Nicht gefunden';
    $('rpoints').textContent = `+${r.result.points} Punkte`;
    $('rscore').textContent = `Gesamt: ${r.score}`;
    $('next').textContent = r.done ? 'Ergebnis' : 'Weiter';
    show('result');
    $('next').focus();
  } catch (e) {
    setError(e.message + ' – Enter zum Wiederholen');
    busy = false;
  }
}

async function next() {
  if (!pending || busy) return;
  const r = pending;
  if (r.done) { pending = null; $('final').textContent = `${r.score} Punkte`; show('end'); return; }
  busy = true;
  try {
    const q = await api('POST', `/api/runs/${run.runId}/next`);
    pending = null;
    showQuestion(q.question.index, q.question.text, q.remainingMs);
  } catch (e) { setError(e.message); busy = false; }
}

let starting = false;
async function start() {
  if (starting) return;
  starting = true;
  const name = $('name').value;
  localStorage.setItem('name', name);
  try {
    run = await api('POST', '/api/runs', { name });
    score = 0;
    showQuestion(0, run.question.text, run.remainingMs);
  } catch (e) { setError(e.message); }
  starting = false;
}

$('go').onclick = start;
$('name').onkeydown = e => { if (e.key === 'Enter') start(); };
$('send').onclick = () => send();
$('answer').onkeydown = e => { if (e.key === 'Enter') send(); };
$('next').onclick = next;
$('again').onclick = showStart;
showStart();
