@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
where git >nul 2>&1
if errorlevel 1 (
  echo Git yok. GitHub'dan ZIP indirip uzerine cikar (pc\ayar.json dosyan silinmez, kendi ayarin kalir).
  pause
  exit /b 1
)
git pull
pause
