@echo off
chcp 65001 >nul
title Talas Kopru
cd /d "%~dp0"
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"
:dongu
node server.js
if errorlevel 3 (
  echo.
  echo Kopru zaten calisiyor ^(muhtemelen otomatik baslatma gorevi^). Tarayicida http://localhost:8080/ ac.
  echo Bu pencereyi kapatabilirsin.
  pause
  exit /b 0
)
echo.
echo Kopru kapandi. 5 saniye sonra yeniden baslatiliyor... (kapatmak icin bu pencereyi kapat)
ping -n 6 127.0.0.1 >nul
goto dongu
