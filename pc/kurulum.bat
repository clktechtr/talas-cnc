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
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js bulunamadi.
  where winget >nul 2>&1
  if not errorlevel 1 (
    echo winget ile Node.js LTS kuruluyor...
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    echo Kurulum bitti. Bu pencereyi kapatip kurulum.bat dosyasini TEKRAR yonetici olarak calistir.
  ) else (
    echo https://nodejs.org adresinden "LTS" surumunu kur, sonra kurulum.bat dosyasini tekrar calistir.
  )
  pause
  exit /b 1
)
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

echo [5/5] Oturum acilinca otomatik baslatma...
schtasks /create /tn "Talas Kopru" /tr "\"%~dp0baslat.bat\"" /sc onlogon /rl highest /f

echo.
echo TAMAM. Simdi baslat.bat dosyasini calistir, sonra telefondan PC adresini ac.
echo Sirada elle yapilacaklar icin README.md dosyasina bak (Aygit Yoneticisi USB guc ayari, otomatik oturum, BIOS).
pause
