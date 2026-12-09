# Bitetilion

Lokales Krillion-artiges Quiz: 7 Fragen pro Runde, 25 s pro Frage, je seltener die Antwort, desto mehr Punkte.

## Starten (Windows, PowerShell)

```powershell
$env:EDITOR_PASSWORD = "dein-passwort"
npm start
```

- Spiel: `http://<IP-deines-PCs>:3000` (IP mit `ipconfig` nachsehen). Auf dem PC selbst: `http://localhost:3000`.
- Editor: `/editor.html` (Passwort wie oben). Dort Fragen, Antworten, Seltenheitsstufen und Einstellungen pflegen.
- Optional: `PORT` und `DB_PATH` als Umgebungsvariablen.

## Tippfehler-Toleranz

Wörter ab 5 Buchstaben dürfen 1 Tippfehler haben, ab 9 Buchstaben 2. Sehr ähnliche Antworten (z. B. Gambia und Zambia) können dadurch verwechselt werden. Dann in den Editor-Einstellungen „Tippfehler tolerieren“ ausschalten.

## Firewall

Beim ersten Start fragt Windows, ob Node.js im Netzwerk erlaubt sein soll: „Private Netzwerke“ zulassen. Sonst erreichen Freunde den Server nicht.

## Daten

Alles liegt in `data/bitetilion.db`. Diese Datei sichern, um Fragen und Bestenliste zu behalten.

## Tests

```powershell
npm test
```

Läuft ohne zusätzliche Pakete (Node 24).
