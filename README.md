# Talaş CNC

Arduino UNO + GRBL için çizim, PCB ve CNC kontrol programı. Tarayıcıda çalışır, kurulum gerektirmez.

## PC'ye yükleme
1. Chrome veya Edge ile yayın adresini aç: https://clktechtr.github.io/talas-cnc/
2. Adres çubuğundaki **Yükle** simgesine bas (veya menü > "Talaş CNC'yi yükle").
3. Başlat menüsünden ve masaüstünden açılır, kendi penceresi olur. İnternetsiz de çalışır.

Güncellemeler otomatik gelir: program açıkken en geç 30 dakikada bir, kapatıp açınca hemen kontrol edilir. Yeni sürüm hazırsa altta turuncu bir bildirim çıkar; işin bitince tıklayıp yenile.

## Geliştirme
Statik dosyalardır, derleme gerekmez. `main` dalına gönderilen her değişiklik GitHub Pages'e otomatik yayınlanır.
Yerelde denemek için: `python3 -m http.server` ve `http://localhost:8000`.
