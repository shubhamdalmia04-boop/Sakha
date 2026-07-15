@echo off
rem Launched from the Sakha installer's Finish page. Runs the bundled
rem quickstart script in a normal console window so multi-minute steps
rem (Node/Ollama/Docker downloads, pnpm build) show real progress instead
rem of sitting behind the installer wizard's static progress bar.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File ".\scripts\windows-quickstart.ps1"
pause
