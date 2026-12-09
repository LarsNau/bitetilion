# Bitetilion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ein lokales Krillion-artiges Quiz (Webseite + Server) mit Editor für Fragen, Antworten und Seltenheitsstufen.

**Architecture:** Ein Node.js-Prozess ohne npm-Abhängigkeiten: `node:http` für die Routen, `node:sqlite` (in Node 24 eingebaut) als Datei-Datenbank, `node:test` für Tests. Laufende Runden liegen im Speicher, abgeschlossene Runden, Fragen und Einstellungen in SQLite. Das Frontend ist statisches HTML/JS ohne Framework.

**Tech Stack:** Node v24.15 (installiert), `node:sqlite`, `node:test`, plain HTML/JS.

**Spec:** `docs/superpowers/specs/2026-12-09-bitetilion-design.md`

## Global Constraints

- Pro Runde standardmäßig **7** Fragen (Einstellung `questionsPerRound`), **25** s pro Frage (`secondsPerQuestion`).
- **5 Stufen** mit den Standardwerten: Plankton 15, Schooler 30, Rare 60, Deep Cut 85, One in a Krillion 100 (Index 0–4, in Einstellung `tiers` änderbar). Maximal 700 Punkte bei 7 Fragen.
- Nicht gefundene Antwort und Zeitüberschreitung = 0 Punkte.
- Groß-/Kleinschreibung und Akzente egal; Tippfehler-Toleranz per Einstellung `fuzzy` (an/aus).
- Editor-API nur mit gemeinsamem Passwort (Header `x-editor-password`, Wert aus Umgebungsvariable `EDITOR_PASSWORD`; der Server startet nicht ohne sie).
- Zeitprüfung serverseitig. Keine Konten, keine Teams, kein VS-Modus, ein Pack.
- Keine npm-Abhängigkeiten.
- Alle Texte von Spielern und Autoren werden im Frontend mit `textContent` angezeigt, nie als HTML.

## Review Focus

- Leere/nur aus Leerzeichen bestehende Antwort: 0 Punkte, Runde läuft normal weiter, kein Absturz.
- Antwort nach Ablauf der Zeit: 0 Punkte, auch wenn sie korrekt wäre.
- Antwort doppelt oder nach Rundenende senden: wird abgelehnt (HTTP 409), Punkte zählen nicht doppelt.
- Weniger Fragen mit Antworten in der Datenbank als `questionsPerRound`, oder gar keine: Runde nutzt, was da ist; bei 0 gibt es eine klare Fehlermeldung statt Absturz.
- HTML/Skript in Namen, Antworten oder Fragentext und sehr lange Eingaben: werden nicht ausgeführt, überlange Eingaben abgeschnitten bzw. abgelehnt.

---

## Dateien

- `package.json` – Skripte `start`, `test`
- `src/db.js` – öffnet DB, Schema, Einstellungen
- `src/match.js` – Normalisieren und Antwort-Matching
- `src/game.js` – Rundenlogik im Speicher
- `src/server.js` – HTTP-Routen, statische Dateien, Editor-Auth
- `public/index.html`, `public/play.js` – Spieler-Oberfläche
- `public/editor.html`, `public/editor.js` – Editor
- `public/style.css` – gemeinsames Aussehen
- `test/*.test.js` – je ein Test pro `src/`-Datei

### Task 1: Projektgerüst und Datenbank

**Files:**
- Create: `package.json`, `src/db.js`, `test/db.test.js`, `.gitignore` (`data/`, `node_modules/`)

**Interfaces:**
- Produces: `openDb(path: string): DatabaseSync` (`':memory:'` erlaubt, legt Schema an), `getSettings(db): {questionsPerRound:number, secondsPerQuestion:number, fuzzy:boolean, tiers:{name:string, points:number}[]}`, `setSettings(db, partial): void`.
- Schema: `questions(id INTEGER PK, text TEXT)`, `answers(id INTEGER PK, question_id INTEGER REFERENCES questions ON DELETE CASCADE, text TEXT, variants TEXT, tier INTEGER)` (`variants` = zeilengetrennte Schreibvarianten), `unmatched(id INTEGER PK, question_id INTEGER REFERENCES questions ON DELETE CASCADE, input TEXT, count INTEGER, UNIQUE(question_id, input))`, `runs(id INTEGER PK, name TEXT, score INTEGER, finished_at TEXT)`, `settings(key TEXT PK, value TEXT)`. Fremdschlüssel per `PRAGMA foreign_keys = ON`.

- [ ] **Step 1:** `git init`, `package.json` mit `"scripts": {"start": "node src/server.js", "test": "node --test"}` anlegen.
- [ ] **Step 2: Failing test** in `test/db.test.js`: `getSettings(openDb(':memory:'))` liefert `questionsPerRound === 7`, `secondsPerQuestion === 25`, `fuzzy === true`, 5 Stufen mit Punkten `[15,30,60,85,100]`; nach `setSettings(db, {questionsPerRound: 5})` liefert es 5 und lässt die übrigen Werte unverändert; Löschen einer Frage löscht ihre Antworten.
- [ ] **Step 3:** Run `npm test` – erwartet FAIL (Modul fehlt).
- [ ] **Step 4:** `src/db.js` implementieren. Defaults stehen als Konstante in `db.js`; `settings` speichert nur Abweichungen als JSON.
- [ ] **Step 5:** `npm test` – erwartet PASS.
- [ ] **Step 6:** Commit `feat: db schema and settings`.

### Task 2: Antwort-Matching

**Files:**
- Create: `src/match.js`, `test/match.test.js`

**Interfaces:**
- Produces: `normalize(s: string): string` (klein, Akzente per NFD entfernt, alles außer Buchstaben/Ziffern zu Leerzeichen, zusammengezogen, getrimmt), `matchAnswer(input: string, answers: {id:number, text:string, variants:string, tier:number}[], fuzzy: boolean): answer | null`.
- Regel: Treffer, wenn `normalize(input)` gleich `normalize(text)` oder einer Zeile aus `variants` ist. Bei `fuzzy` zusätzlich Levenshtein-Abstand ≤ 1 bei Länge 5–8 und ≤ 2 bei Länge > 8; bei Länge ≤ 4 nie unscharf. Gibt es mehrere Treffer, gewinnt der mit dem kleinsten Abstand. Leere Eingabe → `null`.

- [ ] **Step 1: Failing tests** (Namen): `exact_ignores_case_and_accents` (`"CAFÉ"` trifft `"cafe"`), `variants_match`, `typo_matches_when_fuzzy` (`"Titnaic"` trifft `"Titanic"`), `typo_ignored_when_fuzzy_off`, `short_words_never_fuzzy` (`"cat"` trifft nicht `"car"`), `empty_input_is_null` (`""` und `"   "`), `closest_wins`.
- [ ] **Step 2:** `npm test` – erwartet FAIL.
- [ ] **Step 3:** `src/match.js` implementieren (eigene Levenshtein-Funktion, ein paar Zeilen).
- [ ] **Step 4:** `npm test` – erwartet PASS. Commit `feat: answer matching`.

### Task 3: Rundenlogik

**Files:**
- Create: `src/game.js`, `test/game.test.js`

**Interfaces:**
- Consumes: `openDb`, `getSettings` (Task 1), `matchAnswer` (Task 2).
- Produces:
  - `startRun(db, name: string, now = Date.now()): {runId: string, total: number, seconds: number, question: {index:number, text:string}, remainingMs: number}` – wirft `Error` mit `.status = 409` und Nachricht `"Keine Fragen vorhanden"`, wenn keine Frage mindestens eine Antwort hat. Name auf 20 Zeichen gekürzt, leer → `"Anonym"`. Zieht zufällig `min(questionsPerRound, Anzahl nutzbarer Fragen)` Fragen ohne Wiederholung. Räumt Runden auf, die älter als 2 h sind.
  - `submitAnswer(db, runId: string, text: string, now = Date.now()): {result: {points:number, tierName:string|null, matchedText:string|null, timedOut:boolean}, score:number, done:boolean, next: {index:number, text:string}|null, remainingMs:number|null}` – Text auf 100 Zeichen gekürzt. Unbekannte Runde → `.status = 404`; bereits beendete Runde → `.status = 409`. Frist = Fragenbeginn + `secondsPerQuestion*1000 + 1500` ms (Latenz-Toleranz); danach `timedOut: true`, 0 Punkte. Nicht gefundene Antworten werden in `unmatched` gezählt (`count` +1, nur bei nicht leerer Eingabe und nicht abgelaufener Zeit). Nach der letzten Frage wird die Runde in `runs` gespeichert und aus dem Speicher entfernt.
  - `leaderboard(db, limit = 10): {name:string, score:number}[]` – absteigend nach Punkten.

- [ ] **Step 1: Failing tests** mit In-Memory-DB und festen `now`-Werten: `full_run_scores_by_tier` (2 Fragen, `questionsPerRound=2`, Treffer Stufe 4 und Stufe 0 → Score 115, `done` nach der zweiten), `unknown_answer_scores_zero_and_is_recorded`, `empty_answer_scores_zero_without_crash`, `late_answer_scores_zero_even_if_correct`, `double_submit_after_done_is_409`, `fewer_questions_than_rounds_uses_available`, `no_usable_questions_is_409`, `questions_without_answers_are_skipped`, `name_is_trimmed_and_defaulted`, `leaderboard_sorted_desc`.
- [ ] **Step 2:** `npm test` – erwartet FAIL.
- [ ] **Step 3:** `src/game.js` implementieren; Runden in einer `Map`, `runId` per `crypto.randomUUID()`.
- [ ] **Step 4:** `npm test` – erwartet PASS. Commit `feat: game rounds`.

### Task 4: HTTP-Server und Editor-API

**Files:**
- Create: `src/server.js`, `test/server.test.js`

**Interfaces:**
- Consumes: Task 1–3.
- Produces: `createServer(db, {editorPassword: string}): http.Server`; beim direkten Start (`node src/server.js`) liest die Datei `PORT` (Standard 3000), `EDITOR_PASSWORD` (Pflicht, sonst Abbruch mit Meldung), `DB_PATH` (Standard `data/bitetilion.db`, Ordner wird angelegt) und lauscht auf `0.0.0.0`. Statische Dateien aus `public/` (nur Dateien darin, Pfad-Traversal verhindern; `/` → `index.html`).
- Routen (JSON, Body ≤ 100 KB, sonst 413; Fehler als `{error: string}` mit passendem Status):
  - `POST /api/runs {name}` → `startRun`; `POST /api/runs/:id/answer {text}` → `submitAnswer`; `GET /api/leaderboard`; `GET /api/config` → `{secondsPerQuestion, tiers}` (für die Anzeige).
  - Editor, alle mit Header `x-editor-password` (falsch/fehlend → 401): `GET /api/editor/questions` (Fragen mit `answers[]`), `POST /api/editor/questions {text, answers:[{text, variants, tier}]}`, `PUT /api/editor/questions/:id` (ersetzt Text und komplette Antwortliste; löscht danach `unmatched`-Zeilen dieser Frage, die jetzt per `matchAnswer` treffen), `DELETE /api/editor/questions/:id`, `GET /api/editor/unmatched` (mit Fragentext, nach `count` absteigend), `DELETE /api/editor/unmatched/:id`, `GET`/`PUT /api/editor/settings`.
  - Validierung: Fragentext 1–300 Zeichen, Antworttext 1–100, `tier` ganzzahlig 0–4 (bzw. Anzahl Stufen − 1), `questionsPerRound` 1–50, `secondsPerQuestion` 5–120; sonst 400.

- [ ] **Step 1: Failing tests** gegen einen Server auf Port 0 mit In-Memory-DB (Hilfsfunktion `api(method, path, body, headers)`): `editor_requires_password`, `create_question_then_play_full_run_over_http`, `put_question_replaces_answers_and_clears_matching_unmatched`, `invalid_tier_is_400`, `oversized_body_is_413`, `static_path_traversal_blocked` (`/../src/db.js` → 404), `start_run_without_questions_is_409`, `leaderboard_lists_finished_run`.
- [ ] **Step 2:** `npm test` – erwartet FAIL.
- [ ] **Step 3:** `src/server.js` implementieren (kleiner Router per `req.method + pathname`-Regex, ein Fehler-Wrapper, der `err.status` verwendet, sonst 500).
- [ ] **Step 4:** `npm test` – erwartet PASS. Commit `feat: http server and editor api`.

### Task 5: Spieler-Oberfläche

**Files:**
- Create: `public/index.html`, `public/play.js`, `public/style.css`

**Interfaces:**
- Consumes: Routen aus Task 4.
- Zustände auf einer Seite: Start (Namensfeld, Button „Tauchen“, Bestenliste), Frage (Text „Frage i/n“, Textfeld mit Fokus, Countdown-Anzeige, Enter sendet), Ergebnis (Stufenname und Punkte, Button/Enter „Weiter“), Ende (Gesamtpunkte, „Nochmal“).

- [ ] **Step 1:** HTML/JS/CSS bauen. Countdown wird aus `remainingMs` der Serverantwort gestartet; läuft er ab, sendet der Client automatisch den aktuellen Feldinhalt. Während einer Anfrage ist Senden gesperrt, damit kein Doppelversand entsteht. Fehlermeldungen vom Server (z. B. „Keine Fragen vorhanden“) werden sichtbar angezeigt. Alle Server-/Nutzertexte per `textContent`.
- [ ] **Step 2: Manueller Test** (Editor gibt es erst in Task 6, daher Frage per `curl`/PowerShell `Invoke-RestMethod` mit Passwort anlegen): Server starten (`$env:EDITOR_PASSWORD='test'; npm start`), `http://localhost:3000` öffnen. Erwartet: komplette Runde spielbar, Treffer zeigt die Stufe, Timeout zählt 0 Punkte, `<b>x</b>` als Name erscheint als Text in der Bestenliste.
- [ ] **Step 3:** Commit `feat: player ui`.

### Task 6: Editor-Oberfläche

**Files:**
- Create: `public/editor.html`, `public/editor.js`

**Interfaces:**
- Consumes: Editor-Routen aus Task 4. Passwort wird nach Eingabe in `sessionStorage` gehalten und als Header mitgeschickt; bei 401 erscheint das Passwortfeld erneut.
- Bereiche: Fragenliste mit „Neu“, „Bearbeiten“, „Löschen“ (mit Rückfrage); Formular für Fragentext und Antwortzeilen (Text, Varianten, Stufenauswahl mit Namen und Punkten, Zeile hinzufügen/entfernen); Liste „Eingaben ohne Treffer“ (Frage, Eingabe, Anzahl) mit „Als Antwort hinzufügen“ (öffnet die Frage mit vorbefülltem neuem Antwortzeilen-Text) und „Verwerfen“; Einstellungen (Fragen pro Runde, Sekunden, Tippfehler-Toleranz, Stufennamen und -punkte).

- [ ] **Step 1:** Editor bauen, alle Texte per `textContent`; Serverfehler (400) werden angezeigt.
- [ ] **Step 2: Manueller Test:** Frage mit zwei Antworten verschiedener Stufen anlegen, ändern, löschen; in einer Runde eine unbekannte Antwort tippen und prüfen, dass sie unter „Eingaben ohne Treffer“ erscheint; sie als Antwort übernehmen und prüfen, dass sie danach aus der Liste verschwindet; Einstellung auf 3 Fragen ändern und prüfen, dass eine neue Runde 3 Fragen hat.
- [ ] **Step 3:** Commit `feat: editor ui`.

### Task 7: Betrieb im lokalen Netz

**Files:**
- Create: `README.md`

- [ ] **Step 1:** README (kurz, Deutsch): Start mit `$env:EDITOR_PASSWORD='...'; npm start`, Adresse `http://<IP>:3000` für Freunde, Editor unter `/editor.html`, Hinweis auf die Windows-Firewall-Freigabe für den Port und darauf, dass die Datenbank in `data/bitetilion.db` liegt (diese Datei sichern).
- [ ] **Step 2: Manueller Test:** Vom Handy oder zweiten PC im selben Netz `http://<IP>:3000` öffnen, zwei Runden gleichzeitig spielen, Editor mit falschem und richtigem Passwort ausprobieren. Erwartet: beide Runden laufen unabhängig, falsches Passwort wird abgelehnt.
- [ ] **Step 3:** `npm test` – alle Tests grün. Commit `docs: readme`.

## Selbstprüfung

- Spec-Abdeckung: Rundenablauf, 25 s, Stufen, feste Punkte, Editor, Passwort, Unmatched-Liste, Tippfehler-Schalter, Bestenliste mit Namen, mehrere gleichzeitige Spieler (Runden getrennt per `runId`) sind in Task 1–7 abgedeckt. Der Server prüft die Zeit (Task 3).
- Namen/Typen: `startRun`, `submitAnswer`, `leaderboard`, `matchAnswer`, `normalize`, `getSettings`, `setSettings`, `openDb`, `createServer` werden in den Tasks einheitlich verwendet.
- Offen gelassen (Entscheidung beim Bauen): konkretes Aussehen, genaue Fehlermeldungstexte.
