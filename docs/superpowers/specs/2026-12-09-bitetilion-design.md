# Bitetilion – lokales Krillion-Quiz (Design)

## Intent
Ein Krillion-artiges Quiz für den privaten Gebrauch: läuft auf dem PC/Server des Nutzers im lokalen Netz, gespielt von ihm und ein paar Freunden. Die Freunde sollen Fragen und Antworten über eine Oberfläche selbst anlegen können (Hauptgrund für das Projekt). Gespielt wird wie im Original (krillion.io), nur ohne Online-Betrieb.

## Goals
- Spielablauf wie im Original: pro Runde 7 Fragen (einstellbar), pro Frage ein Freitext-Feld mit 25 s Countdown. Danach Anzeige von Seltenheit und Punkten, dann die nächste Frage; am Ende die Gesamtpunktzahl (max. 700).
- Ein Pack (eine Fragensammlung). Pro Runde werden zufällig 7 Fragen daraus gezogen (meine Annahme, zu bestätigen: ohne Wiederholung in einer Runde).
- Mehrere Personen können gleichzeitig spielen, jeder für sich, jeweils im eigenen Browser.
- Editor-Oberfläche: Fragen anlegen/ändern/löschen. Pro Frage eine Liste gültiger Antworten, jede mit **Seltenheitsstufe** (vom Autor festgelegt, bei jeder Frage) und Schreibvarianten.
- Punkte sind pro Stufe fest: dieselbe Stufe ergibt immer dieselben Punkte.

## Non-goals / Anti-goals
- Kein Online-Hosting, keine Konten, keine Teams, kein VS-Modus, keine Tagesfrage, keine weiteren Packs.
- Seltenheit wird **nicht** aus den Antworten der Spieler berechnet, sondern nur vom Autor gesetzt.
- Fehlschlag wäre: Freunde müssen Dateien von Hand bearbeiten, oder jeder im Netz kann Fragen ändern.

## Constraints
- Läuft auf einem Windows-PC, Zugriff per `http://<IP>:<Port>` im LAN.
- Wenig Aufwand: ein Prozess, eine Datenbankdatei.

## Approaches (Entscheidung: B)
- A: Eine JSON-Datei, die man von Hand bearbeitet. Einfach, verfehlt aber den Hauptzweck (Editor-UI).
- B: Node.js-Server + SQLite + schlichte Webseite ohne Framework. Ein Prozess, Editor und Spiel in einem. **Gewählt.**
- C: Großes Framework mit Konten und Mehrspieler-Räumen. Für 3–5 Freunde unnötig.

## Entscheidungen (vom Nutzer bestätigt)
- Spielablauf und Mehrspieler wie oben.
- 25 s Countdown pro Frage; läuft die Zeit ab, zählt die Frage 0 Punkte.
- 5 Stufen: 15 / 30 / 60 / 85 / 100 Punkte. Namen und Werte sind in einer Einstellung änderbar.
- Nicht gefundene Antwort = 0 Punkte.
- Tippfehler-Toleranz mit Schalter; Groß-/Kleinschreibung egal.
- Nicht gefundene Eingaben werden gespeichert und im Editor als Liste angezeigt, damit der Autor sie nachtragen kann.
- Editor ist durch ein gemeinsames Passwort geschützt.
- Spieler geben einen Namen ein (keine Konten); kleine Bestenliste.

## Meine Calls (bitte prüfen)
- Technik: Node.js + SQLite, Webseite ohne Framework.
- Zufällige Auswahl der 7 Fragen pro Runde, ohne Wiederholung.
- Die Zeit wird serverseitig geprüft, damit niemand den Timer im Browser umgehen kann.
- Bestenliste und Namen sind optional und leicht entfernbar.

## Dem Builder überlassen
Aussehen der Oberfläche, genaue Schwelle der Tippfehler-Toleranz, Port und Startskript, Format der Datenbank-Tabellen, Tests (mindestens für Antwort-Matching und Punktvergabe).
