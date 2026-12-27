# indelibleID 0.2.0
Paket: com.indelibleid.nfs (namespace ve Kotlin paketleri taşındı).
Mevcut proje ve Node/Baileys altyapısı korundu; tasarım gerçek backend API'sine bağlandı.
View-once sarmalayıcıları ve viewOnce işaretli içerik arşivlenmez veya indirilmez. Resmi desteklenmeyen görüntüleme özelliği uygulanmadı; bu istemci resmi WhatsApp entegrasyonu değildir.
GitHub Actions varsayılan debug APK üretir. Kalıcı release imzası için mevcut keystore'un base64 değeri ANDROID_KEYSTORE_BASE64, şifreleri ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_PASSWORD ve alias ANDROID_KEY_ALIAS secret olarak eklenmelidir. Yeni anahtar eski APK ile güncelleme sağlamaz. Paket adı da aynı olmalıdır.
Derleme ve cihaz testi yapılmadı. Önceki 0.1 sürümünden versionCode 2'ye yükseltildi; daha yüksek kurulu sürüm varsa artırılmalıdır.
