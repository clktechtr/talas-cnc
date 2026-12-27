@echo off
chcp 65001 >nul
title Talas Kopru
cd /d "%~dp0"
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"
:dongu
node server.js
echo.
echo Kopru kapandi. 5 saniye sonra yeniden baslatiliyor... (kapatmak icin bu pencereyi kapat)
timeout /t 5 /nobreak >nul
goto dongu
