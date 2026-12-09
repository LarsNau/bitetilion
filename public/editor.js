const $ = id => document.getElementById(id);
const setError = msg => { $('error').textContent = msg || ''; };
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

let settings = null, questions = [], editingId = null;

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', 'x-editor-password': sessionStorage.getItem('pw') || '' },
      body: body && JSON.stringify(body),
    });
  } catch { throw new Error('Server nicht erreichbar'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { showGate(); throw new Error(sessionStorage.getItem('pw') ? 'Falsches Passwort' : ''); }
  if (!res.ok) throw new Error(data.error || 'Fehler ' + res.status);
  return data;
}

function showGate() { $('gate').hidden = false; $('app').hidden = true; }

async function load() {
  try {
    settings = await api('GET', '/api/editor/settings');
  } catch (e) { setError(e.message); return; }
  $('gate').hidden = true; $('app').hidden = false; setError('');
  await refresh();
  renderSettings();
}

async function refresh() {
  try {
    questions = await api('GET', '/api/editor/questions');
    renderList();
    renderUnmatched(await api('GET', '/api/editor/unmatched'));
  } catch (e) { setError(e.message); }
}

function renderList() {
  $('list').replaceChildren(...(questions.length ? questions : [null]).map(q => {
    if (!q) return el('p', { className: 'muted', textContent: 'Noch keine Fragen.' });
    return el('div', { className: 'row' },
      el('div', { style: 'flex:1', textContent: `${q.text}  (${q.answerCount} Antworten)` }),
      el('button', { className: 'secondary', textContent: 'Bearbeiten', onclick: () => openById(q.id) }),
      el('button', { className: 'danger', textContent: 'Löschen', onclick: () => del(q) }));
  }));
}

async function del(q) {
  if (!confirm(`Frage „${q.text}“ wirklich löschen?`)) return;
  try { await api('DELETE', `/api/editor/questions/${q.id}`); if (editingId === q.id) $('form').hidden = true; await refresh(); } catch (e) { setError(e.message); }
}

function tierSelect(value) {
  const s = el('select', {}, ...settings.tiers.map((t, i) => el('option', { value: i, textContent: `${t.name} (${t.points})` })));
  s.value = value;
  return s;
}

function addAnswerRow(a = { text: '', variants: '', tier: 0 }) {
  const row = el('div', { className: 'answer-row' },
    el('div', { className: 'row' },
      el('input', { className: 'a-text', placeholder: 'Antwort', maxLength: 100, value: a.text }),
      Object.assign(tierSelect(a.tier), { className: 'a-tier', style: 'width:auto' }),
      el('button', { className: 'secondary', textContent: '✕', title: 'Entfernen', onclick: () => row.remove() })),
    el('textarea', { className: 'a-variants', rows: 2, placeholder: 'Schreibvarianten, eine pro Zeile', value: a.variants }));
  $('answers').append(row);
}

// Antworten werden nur für die eine geöffnete Frage geladen
async function openById(id, extra) {
  try { openForm(await api('GET', `/api/editor/questions/${id}`), extra); setError(''); } catch (e) { setError(e.message); }
}

function openForm(q, extra) {
  editingId = q ? q.id : null;
  $('formtitle').textContent = q ? 'Frage bearbeiten' : 'Neue Frage';
  $('qtext').value = q ? q.text : '';
  $('answers').replaceChildren();
  (q ? q.answers : [{ text: '', variants: '', tier: 0 }]).forEach(addAnswerRow);
  if (extra) addAnswerRow(extra);
  $('form').hidden = false;
  $('qtext').focus();
}

async function save() {
  const answers = [...document.querySelectorAll('.answer-row')].map(r => ({
    text: r.querySelector('.a-text').value,
    variants: r.querySelector('.a-variants').value,
    tier: Number(r.querySelector('.a-tier').value),
  })).filter(a => a.text.trim());
  const body = { text: $('qtext').value, answers };
  try {
    if (editingId) await api('PUT', `/api/editor/questions/${editingId}`, body);
    else await api('POST', '/api/editor/questions', body);
    $('form').hidden = true; setError('');
    await refresh();
  } catch (e) { setError(e.message); }
}

function renderUnmatched(rows) {
  $('unmatched').replaceChildren(...(rows.length ? rows : [null]).map(u => {
    if (!u) return el('p', { className: 'muted', textContent: 'Keine.' });
    return el('div', { className: 'row' },
      el('div', { style: 'flex:1', textContent: `„${u.input}“ ×${u.count} – ${u.question}` }),
      el('button', { className: 'secondary', textContent: 'Als Antwort', onclick: () => openById(u.question_id, { text: u.input, variants: '', tier: 0 }) }),
      el('button', { className: 'secondary', textContent: 'Verwerfen', onclick: async () => { try { await api('DELETE', `/api/editor/unmatched/${u.id}`); await refresh(); } catch (e) { setError(e.message); } } }));
  }));
}

function renderSettings() {
  $('s-rounds').value = settings.questionsPerRound;
  $('s-secs').value = settings.secondsPerQuestion;
  $('s-fuzzy').checked = settings.fuzzy;
  $('s-tiers').replaceChildren(...settings.tiers.map(t => el('div', { className: 'row' },
    el('input', { className: 't-name', maxLength: 40, value: t.name }),
    el('input', { className: 't-points', type: 'number', min: 0, max: 1000, value: t.points, style: 'width:6em' }))));
}

async function saveSettings() {
  const names = [...document.querySelectorAll('.t-name')], pts = [...document.querySelectorAll('.t-points')];
  try {
    settings = await api('PUT', '/api/editor/settings', {
      questionsPerRound: Number($('s-rounds').value), secondsPerQuestion: Number($('s-secs').value), fuzzy: $('s-fuzzy').checked,
      tiers: names.map((n, i) => ({ name: n.value, points: Number(pts[i].value) })),
    });
    renderSettings(); setError('');
  } catch (e) { setError(e.message); }
}

$('login').onclick = () => { sessionStorage.setItem('pw', $('pw').value); load(); };
$('pw').onkeydown = e => { if (e.key === 'Enter') $('login').click(); };
$('new').onclick = () => openForm(null);
$('addanswer').onclick = () => addAnswerRow();
$('save').onclick = save;
$('cancel').onclick = () => { $('form').hidden = true; };
$('s-save').onclick = saveSettings;
load();
