@echo off
chcp 65001 >nul
title Talas Kopru Kurulum
cd /d "%~dp0"
net session >nul 2>&1
if errorlevel 1 (
  echo Bu dosyayi SAG TIK - "Yonetici olarak calistir" ile ac.
  pause
  exit /b 1
)

set NODEVER=v22.12.0
if exist "%~dp0node\node.exe" goto nodevar
where node >nul 2>&1
if not errorlevel 1 goto nodevar
echo [0/5] Node.js indiriliyor (tasinabilir surum, sisteme kurulmaz)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -UseBasicParsing -Uri https://nodejs.org/dist/%NODEVER%/node-%NODEVER%-win-x64.zip -OutFile '%~dp0node.zip'"
if errorlevel 1 ( echo Node.js indirilemedi. Internet baglantisini kontrol et, ya da https://nodejs.org adresinden LTS kur. & pause & exit /b 1 )
powershell -NoProfile -ExecutionPolicy Bypass -Command "Expand-Archive -Force '%~dp0node.zip' '%~dp0'"
if exist "%~dp0node" rmdir /s /q "%~dp0node"
rename "%~dp0node-%NODEVER%-win-x64" node
del "%~dp0node.zip"
:nodevar
if exist "%~dp0node\node.exe" set "PATH=%~dp0node;%PATH%"
node -v
if errorlevel 1 ( echo Node.js calistirilamadi. & pause & exit /b 1 )

echo [1/5] Paketler kuruluyor...
call npm install --omit=dev
if errorlevel 1 ( echo npm install basarisiz. Internet baglantisini kontrol et. & pause & exit /b 1 )

echo [2/5] Uyku ve hazirda bekletme kapatiliyor...
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change disk-timeout-ac 0
powercfg /h off

echo [3/5] USB secmeli askiya alma kapatiliyor...
powercfg /setacvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0
powercfg /setdcvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 0
powercfg /setactive SCHEME_CURRENT

echo [4/5] Guvenlik duvari izni (TCP 8080, ozel ag)...
netsh advfirewall firewall delete rule name="Talas Kopru" >nul 2>&1
netsh advfirewall firewall add rule name="Talas Kopru" dir=in action=allow protocol=TCP localport=8080 profile=private,domain

echo [5/5] Bilgisayar acilinca (oturum acmadan) otomatik baslatma...
schtasks /delete /tn "Talas Kopru" /f >nul 2>&1
schtasks /create /tn "Talas Kopru" /tr "\"%~dp0baslat.bat\"" /sc onstart /ru SYSTEM /rl highest /f
schtasks /run /tn "Talas Kopru"

echo.
echo TAMAM. Simdi baslat.bat dosyasini calistir, sonra telefondan PC adresini ac.
echo Sirada elle yapilacaklar icin README.md dosyasina bak (Aygit Yoneticisi USB guc ayari, otomatik oturum, BIOS).
pause
