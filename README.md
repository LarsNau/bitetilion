# Bitetilion

Lokales Krillion-artiges Quiz: 7 Fragen pro Runde, 25 s pro Frage, je seltener die Antwort, desto mehr Punkte.

## Starten mit Docker (Linux)

```sh
EDITOR_PASSWORD=dein-passwort docker compose up -d --build
```

Startet App und Postgres. Spiel auf `http://<IP>:3000`. Optional: `PORT` (Host-Port) und `POSTGRES_PASSWORD`.

## Starten ohne Docker (Windows, PowerShell)

Braucht eine laufende Postgres-Datenbank.

```powershell
$env:EDITOR_PASSWORD = "dein-passwort"
$env:DATABASE_URL = "postgres://user:pass@localhost:5432/bitetilion"
npm install
npm start
```

- Spiel: `http://<IP-deines-PCs>:3000` (IP mit `ipconfig` nachsehen). Auf dem PC selbst: `http://localhost:3000`.
- Editor: `/editor.html` (Passwort wie oben). Dort Fragen, Antworten, Seltenheitsstufen und Einstellungen pflegen.
- Optional: `PORT` als Umgebungsvariable.

## Tippfehler-Toleranz

Wörter ab 5 Buchstaben dürfen 1 Tippfehler haben, ab 9 Buchstaben 2. Sehr ähnliche Antworten (z. B. Gambia und Zambia) können dadurch verwechselt werden. Dann in den Editor-Einstellungen „Tippfehler tolerieren“ ausschalten.

## Firewall

Beim ersten Start fragt Windows, ob Node.js im Netzwerk erlaubt sein soll: „Private Netzwerke“ zulassen. Sonst erreichen Freunde den Server nicht.

## Daten

Alles liegt in Postgres (`DATABASE_URL`). Mit Docker im Volume `pgdata`. Sichern z. B. mit `docker compose exec db pg_dump -U bitetilion bitetilion > backup.sql`.

## Tests

```powershell
$env:TEST_DATABASE_URL = "postgres://postgres:postgres@localhost:5432/postgres"
npm test
```

Jeder Test legt ein eigenes Schema in dieser Datenbank an (Node 24).
