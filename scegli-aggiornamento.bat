@echo off
rem Doppio clic: scegli da dove si aggiorna l'exe portable di questo progetto.
cd /d "%~dp0"
set S=scripts\scegli-aggiornamento.ps1
if not exist "%S%" set S=scegli-aggiornamento.ps1
powershell -NoProfile -ExecutionPolicy Bypass -STA -File "%S%"
pause
