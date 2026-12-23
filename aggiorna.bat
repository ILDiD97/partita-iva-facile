@echo off
rem Doppio clic: scarica le modifiche del progetto da GitHub e l'ultimo exe portable in bin\.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\update-exe.ps1"
pause
