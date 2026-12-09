@echo off
rem Passwort fuer den Editor hier aendern:
if not defined EDITOR_PASSWORD set "EDITOR_PASSWORD=aendere-mich"
cd /d "%~dp0"
title Bitetilion
:loop
node src\server.js
echo Server beendet. Neustart in 5 Sekunden (Fenster schliessen zum Beenden)...
timeout /t 5 /nobreak >nul
goto loop
