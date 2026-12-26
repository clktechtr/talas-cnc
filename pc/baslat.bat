@echo off
chcp 65001 >nul
title Talas Kopru
cd /d "%~dp0"
:dongu
node server.js
echo.
echo Kopru kapandi. 5 saniye sonra yeniden baslatiliyor... (kapatmak icin bu pencereyi kapat)
timeout /t 5 /nobreak >nul
goto dongu
