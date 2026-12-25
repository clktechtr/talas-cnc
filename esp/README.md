# Talaş → ESP32-S2 mini (ESP3D) ile WiFi'dan CNC kontrolü

## 1. ESP3D ayarları (WebUI → Settings)
- Network: Hostname `esp-talas-cnc`, Radio mode **Client mode**, SSID/şifre = evdeki WiFi (2,4 GHz). IP'yi router'da bu ESP'ye **sabitle** (DHCP rezervasyonu) ya da sabit IP gir.
- Services: HTTP **Yes / 80**, WebSocket **Yes / 8282** (Talaş bu portu kullanır), usb_cdc Yes.
- System: Target firmware **Grbl**, Baud **115200**, Boot sequence delay 10000 ms (UNO'nun açılmasını bekler).
- Build (`configuration.h`/`platformio.ini`): OTA ve web güncelleme kapalı, `no_ota.csv` bölümü, UART pinleri RX=37 TX=39 (S2 mini'de UART0 pinleri çıkmıyor).

## 2. Bağlantı
`esp/baglanti.svg` şemasına bak. UNO TX → 1 kΩ + 2 kΩ bölücü → GPIO37; GPIO39 → UNO RX; ortak GND; ESP'yi ayrı USB adaptöründen besle.
Gerçek acil stop: motor + mil beslemesini kesen mantar buton (WiFi'dan durdurma güvenlik sayılmaz).

## 3. Talaş'ı ESP'ye yükle (https sayfa ws:// kuramadığı için gerekli)
1. `python3 esp/build_single.py` (ya da hazır `esp/index.html.gz`).
2. ESP3D WebUI → Files → Flash/FS → `index.html.gz` yükle. **Bu ESP3D arayüzünün yerine geçer.** ESP3D'ye dönmek için ESP3D-WEBUI `index.html.gz` dosyasını geri yükle. Ayarlar için `http://ESP-IP/maintenance` sayfası kalır.
3. Telefonda `http://ESP-IP/` aç (https değil). Talaş açılır.

## 4. Bağlanma
Bağlan sekmesi (ya da üstteki Bağlan) → ESP adresi (IP) → port 8282 → **WiFi ile bağlan**. Konsolda `$$` yanıtı gelmeli. Sağ üstteki **Çark** düğmesi telefonda tam ekran el çarkını açar.

## 5. Test baskısı (sırayla, her adım geçmeden sonrakine geçme)
1. **Haberleşme:** motor/mil beslemesi kapalı. WiFi ile bağlan, `$$` ve durum satırı (Idle) gel­sin. Çark ile X'e dokun: konum değişir, motorlar dönmez (güç yok).
2. **Hareket:** motor gücü açık, mil kapalı, Z yukarıda. Çarkla X/Y 1 mm, sonra 10 mm hareket ettir. Duraklat/Devam/Durdur'u dene. Z−'yi sadece 0.1 adımla dene.
3. **Kuru çalıştırma:** PCB modu → Kart → "Örnek Gerber" → Kazı → İş akışını başlat. Aşama penceresinde **"Sadece kuru çalıştır"** işaretle, bit takma, mil kapalı. İzlemeyi bitir, Z'nin kalktığını doğrula.
4. **Z-probe + HM:** probe plakası ve timsah klips ile Z probe + height mapping yap (PC'deki akışla aynı).
5. **Gerçek kazıma:** örnek karttan küçük bir bölgeyle ya da ilk aşamayla (alt yüz izolasyon) gerçek kes. Başında dur, fiziksel acil stop elin altında olsun.
6. **WiFi kopma testi (dikkatli):** kazımada telefonu WiFi'dan çıkar. Talaş gönderimi durur, GRBL tamponu biter ve makine boşa geçer. Mil açıksa elle kapat. Uzun işlerde bu yüzden telefonu açık ve ESP'ye yakın tut.
