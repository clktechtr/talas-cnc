## Kolay yol: exe (önerilen)
Releases > `kopru` > `Talas-Kopru-Windows.zip` indir, bir klasöre çıkar, `Talas Kopru.exe` çift tıkla. Komut istemi yok; tepsi simgesinden yönetilir (adres, port ayarı, günlük, Windows açılınca başlat). Ayrıntı: `OKU-BENI.txt`. Not: "Windows açılınca başlat" kullanıcı oturum açınca çalışır; elektrik gelince tam otomatik için Windows'ta otomatik oturum aç (`netplwiz`) kullan.

## Eski yol: kurulum.bat
# Talaş PC köprüsü

Telefon (WiFi) ⇄ **PC** ⇄ USB ⇄ Arduino UNO (GRBL: CNC, plotter). ESP gerekmez.

```
Telefon  ──WiFi──►  PC (bu program, :8080)  ──USB──►  CNC (COM?)
                                            ──USB──►  Plotter (COM?)
```

Telefonda `http://PC-IP:8080/` açılır: CNC için **Talaş**, plotter için plotter uygulaması. Talaş köprüden açıldığında PC'ye kendiliğinden bağlanır, bağlantı kopunca yeniden dener.

> Durum: Bu sürüm sahte bir seri portla (Linux) denendi. Windows'ta ve gerçek makinede henüz denenmedi.

## Kurulum (PC, Windows)
1. Bu repoyu indir: GitHub → Code → Download ZIP, `C:\talas-cnc` gibi bir yere çıkar (ya da `git clone`).
2. `pc\kurulum.bat` dosyasına **sağ tık → Yönetici olarak çalıştır**. Şunları yapar:
   Node.js yoksa taşınabilir sürümü `pc\node` klasörüne indirir (Windows 10/11 LTSC'de winget olmadığı için sisteme kurmaz), paketleri indirir, uykuyu/hazırda bekletmeyi kapatır, USB seçmeli askıya almayı kapatır, güvenlik duvarında 8080 portuna izin verir, bilgisayar açılınca (oturum açmasan bile) köprüyü SYSTEM olarak başlatan görev ekler ve hemen başlatır.
3. `pc\baslat.bat` ile başlat. Pencerede `http://192.168.x.x:8080/` adresi yazar.
4. Telefondan o adresi aç → **Port ayarları**'ndan CNC ve Plotter için USB portunu seç, ad ver, Kaydet.
5. Telefonda CNC kartındaki **Aç** → Talaş açılır, kendiliğinden bağlanır.

Telefonda ana ekrana ekle (Chrome menüsü → Ana ekrana ekle) ile kısayol yapılır.
PC'ye sabit IP ver (router'dan, DHCP rezervasyonu): adres değişirse telefon bulamaz.

## Elle yapılacaklar (programın yapamadığı)
- **Elektrik gelince PC açılsın:** BIOS → *Restore on AC Power Loss* / *AC Back* → **Power On**.
- Köprü oturum açmadan başlar; otomatik oturum şart değil. Yine de pencere görmek istersen `netplwiz` ile parolasız oturum açabilirsin.
- **USB kök hub güç yönetimi:** Aygıt Yöneticisi → Evrensel Seri Veri Yolu denetleyicileri → her *USB Root Hub / Generic USB Hub* → Özellikler → Güç Yönetimi → "Gücü tasarruf etmek için bilgisayarın bu aygıtı kapatmasına izin ver" **kapalı**.
- Windows Update'in gece otomatik yeniden başlatmasını kapat veya etkin saatleri ayarla (iş sırasında yeniden başlamasın).
- Arduino USB kablosu kısa ve kaliteli olsun; mümkünse ferritli.

## Önemli
- Seri port köprü açılınca **açılır ve açık kalır** (Arduino her telefon bağlanışında resetlenmez). Bir portu aynı anda tek program kullanabilir: köprü açıkken Candle/UGS/plotterin eski uygulaması aynı portu açamaz.
- Köprüyü yeniden başlatmak ya da port ayarını değiştirmek Arduino'yu bir kez resetler: iş sıfırını yeniden doğrula.
- Acil durdurma **fiziksel** olmalı (motor/mil beslemesini kesen). WiFi'den Durdur güvenlik durdurması değildir.
- Şu an işi **telefondaki Talaş** satır satır besliyor. Telefon uyur/WiFi kopar ya da sayfa kapanırsa iş durur (Talaş ekranı açık tutmaya çalışır). İşi PC'ye bırakıp telefon kapansa bile sürdürmek bir sonraki adım.
- Ağ güvenliği (parola/PIN) yok: ev ağındaki herkes bağlanabilir. İlk aşamada bilerek böyle.

## Ayarlar ve kayıtlar
- `pc\ayar.json`: portlar, adlar, baud, köprü portu (varsayılan 8080).
- `pc\olaylar.log`: köprü olayları (port açıldı/koptu, GRBL hata ve alarm satırları, telefon bağlandı/ayrıldı). Telefonda ana sayfadan "Olay günlüğü".
- Talaş içindeki 🔔 Bildirimler ayrıca telefondaki tarayıcıda kayıt tutar.

## Plotter uygulaması
Plotter uygulamanı repoya `plotter/` klasörü olarak koy (`plotter/index.html` ...). Köprü `http://PC-IP:8080/plotter/` altında servis eder. Uygulama köprüye `ws://PC-IP:8080/ws/plotter` adresinden bağlanır (ham GRBL, satır sonu `\n`, gerçek zamanlı komutlar `?` `!` `~` `0x18`).


## PC tarafı iş gönderimi
Talaş köprüden açıldıysa ve iş 25 satırdan uzunsa, G-code bir kez PC'ye yüklenir (`POST /api/job/<cihaz>`) ve GRBL'ye PC satır satır besler. Telefon uyusa, WiFi kopsa, sayfa kapansa iş sürer; telefon yeniden bağlanınca işe katılır, bittiyse/hata verdiyse bildirim günlüğüne yazar. İş sırasında telefondan yalnızca `? ! ~ Ctrl-X` ve geçersiz kılma baytları geçer. Hata, alarm, reset veya USB kopması işi durdurur (PC otomatik devam etmez). `GET /api/job/<cihaz>` son işin durumunu verir; durum satırları WS'de `[TALAS:JOB:{json}]` olarak yayınlanır.

## 3B yazıcı (Marlin) — GERÇEK YAZICIDA DENENMEDİ
Adres: `http://PC-IP:8080/yazici/`. Dilimleme için PC'ye **PrusaSlicer** kur (`C:\Program Files\Prusa3D\PrusaSlicer`; başka yerdeyse `yazici.json` içine `"slicer"` yolunu yaz).

### Kurulu sisteme dokunmadan deneme
Bu dalı ZIP indir, çıkar, `pc\deneme.bat` çift tıkla (kurulu exe'deki Node'u kullanır; port 8090, ayrı ayar klasörü).

### SD karttan baskı (önerilen)
Dilimle → **G-code indir** → kartı ekrana tak → ekrandan bas. Baskı sürerken Base kartının USB'sini takma / köprüde port açma: kart resetlenir. Bu yolda PC sıcaklık izleyemez ve bildirim vermez.

### İlk deneme sırası
1. Port ayarları: "3B Yazıcı" için Base kartının USB portunu seç.
2. Yazıcı sayfası → **Yazıcıyı tanı (M115)**: Marlin sürümü, baud, termal koruma, acil ayrıştırıcı.
3. Yazıcı ayarlarını gir (tabla, nozul, filament, sıcaklık sınırları).
4. Soğukken ısıtıcı ve hareket denemesi yap, sonra küçük bir parçayı başında durarak bas.
5. Boş tablada: baskı sırasında USB'yi çek ve 5 dk bekle; yazıcı `M85` ile kendini kapatmalı. Kapatmıyorsa PC kopmasına karşı koruma YOK demektir.

### Güvenlik
- Termal koruma firmware işidir; PC yerine geçemez. `Cap:THERMAL_PROTECTION:1` değilse `Configuration.h` içinde doğrula.
- USB kopar / PC kapanırsa: yazıcının gücünü kes veya başına git. `M85` (baskıda 300 sn, duraklamada 1 saat) yalnızca son çaredir; G-code'da M0/M600 varsa kurulmaz.
- "Acil durdur" (M112) yazılımdır; elinin altında güç anahtarı olsun.
- Port açılınca kart **resetlenir**: ekrandan/SD'den baskı sürerken PC'yi açma, köprüyü başlatma/güncelleme, "tanı"ya basma.
- PC'den baskı sürerken TFT ekrandan hareket/baskı komutu verme.
- Ağda parola yok.
