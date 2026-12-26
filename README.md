# Mesaj Arşiv

WhatsApp'a "ikinci cihaz" (linked device) olarak bağlanan, mesaj/medyayı kendi
veritabanında saklayan ve "Herkese Sil" ile silinen mesajları içerikle birlikte
(köşesinde 🗑️ rozetiyle) göstermeye devam eden bir araç.

⚠️ **Önemli:** Bu proje WhatsApp'ın resmi olmayan (reverse-engineered) Web
protokolünü kullanan `Baileys` kütüphanesine dayanır. Sadece **kendi hesabın**
için kullan. WhatsApp bu tür istemcileri tespit edip hesabı geçici/kalıcı
kısıtlayabilir. Bağlı cihaz, WhatsApp'taki "Bağlı Cihazlar" listesinde her
zaman görünür durumdadır — gizli değildir.

## Kurulum (sunucu gerekmez)

1. Projeyi GitHub’a yükle; Actions sekmesinden `mesaj-arsiv-apk` dosyasını indir.
2. APK’yı kur, "Bildirim erişimi ver" de, numaranı yazıp kodu WhatsApp’a gir.
3. Pil ayarlarından uygulamaya kısıtlama olmamasını seç.

Yalnızca arm64 telefonlar.

## Nasıl

- `backend/index.js`: Baileys ile WhatsApp'a bağlanır, gelen her mesaj/medyayı
  `store.js` üzerinden `db.json`'a kaydeder.
- Biri "Herkese Sil" yaptığında WhatsApp bir `protocolMessage` (REVOKE) event'i
  yollar; bunu yakalayıp veritabanındaki kaydı **silmeden**, `deleted=true`
  olarak işaretliyoruz.
- `backend/public/`: WhatsApp benzeri basit bir arayüz; silinen mesajlarda
  köşede 🗑️ rozeti gösterir, içerik olduğu gibi durur.
- `android/`: Bu arayüzü telefonda tam ekran gösteren ince bir WebView sarmalayıcı.

## Yol haritası

- [ ] SQLite + şifreleme (şu an düz JSON dosyası — hassas veri, üretimde şifrelenmeli)
- [ ] Instagram / TikTok entegrasyonu (ana ekranda yer ayrıldı, "yakında" olarak işaretli)
- [ ] Medyayı telefonda daha kalıcı/organize saklama
- [ ] Node.js'i Android içine gömüp ayrı bilgisayar gerektirmeyen tek-APK çözüm
      (nodejs-mobile gibi araçlarla ileri seviye bir iyileştirme)
