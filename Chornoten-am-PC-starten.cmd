@echo off
title Chornoten
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte von https://nodejs.org installieren.
  pause
  exit /b 1
)
echo.
echo  Chornoten laeuft jetzt unter http://localhost:8765/
echo  Der Browser oeffnet sich gleich von selbst.
echo  Dieses Fenster offen lassen, solange du die App am PC benutzt.
echo.
node "werkzeuge\server.js" --open
pause
