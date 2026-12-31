@echo off
chcp 65001 >nul
title Talas Kopru DENEME (port 8090)
rem Kurulu kopruye dokunmaz: ayri port (8090), ayri ayar klasoru, yalnizca yazici.
cd /d "%~dp0"
set "KURULU=%LOCALAPPDATA%\TalasKopru\program"
set "TALAS_DATA=%LOCALAPPDATA%\TalasKopruDeneme"
if not exist "%KURULU%\node\node.exe" (
  echo Kurulu Talas Kopru bulunamadi: "%KURULU%"
  pause
  exit /b 1
)
set "NODE_PATH=%KURULU%\app\node_modules"
if not exist "%TALAS_DATA%" mkdir "%TALAS_DATA%"
if not exist "%TALAS_DATA%\ayar.json" >"%TALAS_DATA%\ayar.json" echo {"port":8090,"devices":{}}
if not exist "%TALAS_DATA%\yazici.json" >"%TALAS_DATA%\yazici.json" echo {"bedX":300,"bedY":300,"bedZ":350,"nozzle":0.4,"filament":1.75,"hotMax":260,"bedMax":110}
echo Telefondan: http://PC-IP:8090/yazici/    PC'de: http://localhost:8090/yazici/
echo Kapatmak icin bu pencereyi kapat.
"%KURULU%\node\node.exe" server.js
pause
