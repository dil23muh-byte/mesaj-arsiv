package com.indelibleid.nfs

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    private var page: WebView? = null
    private var root: LinearLayout? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val service = Intent(this, NodeService::class.java)
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(service) else startService(service)
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; fitsSystemWindows = true }
        setContentView(root)
        applyScreenshotFlag()
        val sigOk = checkSignature()
        if (isRooted() && !sigOk) { showBlocked(); return }
        if (!sigOk) android.widget.Toast.makeText(this,
            "Uyarı: uygulama imzası beklenenden farklı (değiştirilmiş/yeniden paketlenmiş olabilir).",
            android.widget.Toast.LENGTH_LONG).show()
        else if (isRooted()) android.widget.Toast.makeText(this,
            "Bilgi: cihazın root'lu görünüyor.", android.widget.Toast.LENGTH_SHORT).show()
        showLockOrContinue()
    }

    private fun allGranted(): Boolean {
        val notif = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")?.contains(packageName) == true
        val storage = if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
            else checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") == 0
        val battery = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        val postNotif = Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == 0
        return notif && storage && battery && postNotif
    }

    private fun showPermissions() {
        if (allGranted()) { showWebView(); return }
        val r = root ?: return
        r.removeAllViews()
        val pad = (resources.displayMetrics.density * 20).toInt()
        val scroll = ScrollView(this)
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad * 2, pad, pad) }
        box.addView(TextView(this).apply { text = "indelibleID"; textSize = 26f; setTypeface(typeface, android.graphics.Typeface.BOLD) })
        box.addView(TextView(this).apply {
            text = "Uygulamanın düzgün çalışması için birkaç izin gerekiyor. Her biri ne için kullanılıyor:"
            setPadding(0, pad / 2, 0, pad)
        })
        fun item(title: String, why: String, granted: Boolean, action: () -> Unit) {
            box.addView(TextView(this).apply {
                text = (if (granted) "\u2713 " else "\u2022 ") + title
                textSize = 17f
                setTypeface(typeface, android.graphics.Typeface.BOLD)
                setPadding(0, pad / 2, 0, 0)
            })
            box.addView(TextView(this).apply { text = why; setPadding(0, 0, 0, pad / 4) })
            if (!granted) box.addView(Button(this).apply { text = "Aç"; setOnClickListener { action() } })
        }
        val notif = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")?.contains(packageName) == true
        item("Bildirim erişimi", "İnternet kısa süreliğine bile açılsa, silinmeden önceki mesaj/resim bildirimlerini yakalayıp arşivlemek için gerekli.", notif) {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        }
        val storage = if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
            else checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") == 0
        item("Dosya/depolama erişimi", "İndirdiğin fotoğraf, video ve belgeleri telefonundaki indelibleID klasörüne kaydetmek için gerekli.", storage) {
            if (Build.VERSION.SDK_INT >= 30) startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
            else requestPermissions(arrayOf("android.permission.WRITE_EXTERNAL_STORAGE"), 2)
        }
        val battery = getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)
        item("Pil optimizasyonu hariç tutma", "Android uygulamayı arka planda kapatmasın diye gerekli; kapatılırsa mesajlar anında kaydedilemeyebilir.", battery) {
            @Suppress("BatteryLife")
            startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName")))
        }
        if (Build.VERSION.SDK_INT >= 33) {
            val postNotif = checkSelfPermission("android.permission.POST_NOTIFICATIONS") == 0
            item("Bildirim gösterme", "Arşiv servisinin çalıştığını gösteren kalıcı bildirim için gerekli.", postNotif) {
                requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
            }
        }
        val buttons = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(0, pad, 0, 0) }
        buttons.addView(Button(this).apply { text = "Devam et"; setOnClickListener { showPermissions() } })
        buttons.addView(TextView(this).apply {
            text = "Şimdilik atla"
            gravity = Gravity.CENTER
            setPadding(0, pad / 2, 0, 0)
            setOnClickListener { showWebView() }
        })
        box.addView(buttons)
        scroll.addView(box)
        r.addView(scroll)
    }

    private fun showWebView() {
        val r = root ?: return
        r.removeAllViews()
        val web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(Bridge(), "Native")
        val url = "http://127.0.0.1:3000/?t=" + NodeService.token(this)
        web.webViewClient = object : WebViewClient() {
            override fun onReceivedError(v: WebView, req: android.webkit.WebResourceRequest, e: android.webkit.WebResourceError) {
                if (!req.isForMainFrame) return
                val log = java.io.File(filesDir, "data/log.txt")
                val all = if (log.exists()) log.readText() else ""
                val err = if (all.contains("HATA")) "<pre style='white-space:pre-wrap;font-size:11px;text-align:left'>" +
                    android.text.TextUtils.htmlEncode(all.takeLast(2000)) + "</pre>" else ""
                v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><style>" +
                    "body{background:#060a1c;color:#e8ecff;font-family:sans-serif;text-align:center;padding:30vh 24px 0}" +
                    "i{display:block;width:56px;height:56px;margin:0 auto 24px;border-radius:50%;border:5px solid #1c2450;" +
                    "border-top-color:#22e6e0;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}</style>" +
                    "<i></i><h2>indelibleID</h2><p>Hazırlanıyor, ilk açılış biraz sürebilir…</p>" + err, "text/html", "utf-8", null)
                v.postDelayed({ v.loadUrl(url) }, 3000)
            }
        }
        web.loadUrl(url)
        r.addView(web, LinearLayout.LayoutParams(-1, -1))
        page = web
    }

    inner class Bridge {
        @android.webkit.JavascriptInterface
        fun version(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: ""

        @android.webkit.JavascriptInterface
        fun hasPin(): Boolean = prefs().contains("pin")

        @android.webkit.JavascriptInterface
        fun setPin(pin: String): Boolean {
            if (!pin.matches(Regex("\\d{4}"))) return false
            prefs().edit().putString("pin", hash(pin)).apply()
            unlockedThisSession = true
            return true
        }

        @android.webkit.JavascriptInterface
        fun clearPin(): Boolean { prefs().edit().remove("pin").apply(); return true }

        @android.webkit.JavascriptInterface
        fun biometricAvailable(): Boolean = canUseBiometric()

        @android.webkit.JavascriptInterface
        fun getBiometric(): Boolean = prefs().getBoolean("biometric", false)

        @android.webkit.JavascriptInterface
        fun setBiometric(on: Boolean) { prefs().edit().putBoolean("biometric", on).apply() }

        @android.webkit.JavascriptInterface
        fun getLockAfter(): Long = prefs().getLong("lock_after", 0L) / 1000

        @android.webkit.JavascriptInterface
        fun setLockAfter(seconds: Long) { prefs().edit().putLong("lock_after", seconds * 1000).apply() }

        @android.webkit.JavascriptInterface
        fun getScreenshotBlock(): Boolean = prefs().getBoolean("screenshot_block", true)

        @android.webkit.JavascriptInterface
        fun setScreenshotBlock(on: Boolean) { prefs().edit().putBoolean("screenshot_block", on).apply(); applyScreenshotFlag() }

        @android.webkit.JavascriptInterface
        fun signatureOk(): Boolean = checkSignature()

        @android.webkit.JavascriptInterface
        fun saveBinaryBase64(b64: String, name: String): String {
            if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
                return "İzni açıp tekrar dene"
            }
            return try {
                val bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT)
                val dir = java.io.File(Environment.getExternalStorageDirectory(), "indelibleID").apply { mkdirs() }
                val to = java.io.File(dir, java.io.File(name).name)
                to.writeBytes(bytes)
                android.media.MediaScannerConnection.scanFile(this@MainActivity, arrayOf(to.path), null, null)
                "Kaydedildi: indelibleID/" + to.name
            } catch (e: Exception) { "Kaydedilemedi" }
        }

        @android.webkit.JavascriptInterface
        fun saveText(text: String, name: String): String {
            if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
                return "İzni açıp tekrar dene"
            }
            return try {
                val dir = java.io.File(Environment.getExternalStorageDirectory(), "indelibleID").apply { mkdirs() }
                val to = java.io.File(dir, java.io.File(name).name)
                to.writeText(text)
                android.media.MediaScannerConnection.scanFile(this@MainActivity, arrayOf(to.path), null, null)
                "Kaydedildi: indelibleID/" + to.name
            } catch (e: Exception) { "Kaydedilemedi" }
        }

        @android.webkit.JavascriptInterface
        fun copy(text: String) {
            val cm = getSystemService(android.content.ClipboardManager::class.java)
            cm.setPrimaryClip(android.content.ClipData.newPlainText("indelibleID", text))
        }

        @android.webkit.JavascriptInterface
        fun save(rel: String, name: String): String {
            if (Build.VERSION.SDK_INT >= 30 && !Environment.isExternalStorageManager()) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:$packageName")))
                return "İzni açıp tekrar dene"
            }
            if (Build.VERSION.SDK_INT < 30 && checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") != 0) {
                requestPermissions(arrayOf("android.permission.WRITE_EXTERNAL_STORAGE"), 2)
                return "İzin verip tekrar dene"
            }
            return try {
                val mediaRoot = java.io.File(getExternalFilesDir(null), "media").canonicalFile
                val from = java.io.File(mediaRoot, rel).canonicalFile
                require(from.path.startsWith(mediaRoot.path + "/"))
                val dir = java.io.File(Environment.getExternalStorageDirectory(), "indelibleID").apply { mkdirs() }
                val to = java.io.File(dir, java.io.File(name).name)
                from.copyTo(to, true)
                android.media.MediaScannerConnection.scanFile(this@MainActivity, arrayOf(to.path), null, null)
                "Kaydedildi: indelibleID/" + to.name
            } catch (e: Exception) { "Kaydedilemedi" }
        }
    }

    private fun applyScreenshotFlag() {
        val on = prefs().getBoolean("screenshot_block", true)
        if (on) window.setFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE, android.view.WindowManager.LayoutParams.FLAG_SECURE)
        else window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }

    private fun prefs() = getSharedPreferences("lock", MODE_PRIVATE)
    private var unlockedThisSession = false
    private var lastPause = 0L

    private fun canUseBiometric(): Boolean {
        val m = androidx.biometric.BiometricManager.from(this)
        return m.canAuthenticate(androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG) ==
            androidx.biometric.BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun showBiometric(saved: String) {
        val executor = androidx.core.content.ContextCompat.getMainExecutor(this)
        val prompt = androidx.biometric.BiometricPrompt(this, executor, object : androidx.biometric.BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: androidx.biometric.BiometricPrompt.AuthenticationResult) {
                unlockedThisSession = true; showPermissions()
            }
            override fun onAuthenticationError(code: Int, msg: CharSequence) { showPinScreen(saved) }
        })
        val info = androidx.biometric.BiometricPrompt.PromptInfo.Builder()
            .setTitle("indelibleID").setSubtitle("Kilidi açmak için doğrula")
            .setNegativeButtonText("PIN kullan").build()
        prompt.authenticate(info)
    }

    private fun showBlocked() {
        val r = root ?: return
        r.removeAllViews()
        val pad = (resources.displayMetrics.density * 20).toInt()
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad * 6, pad, pad) }
        box.addView(TextView(this).apply {
            text = "Bu kurulum doğrulanamadı.\n\nCihaz root'lu ve uygulama imzası beklenenle eşleşmiyor; " +
                "APK değiştirilmiş veya kopyalanmış olabilir. Orijinal sürümü GitHub reposundan indir."
            textSize = 16f
        })
        r.addView(box)
    }

    private fun showLockOrContinue() {
        val saved = prefs().getString("pin", null)
        val lockAfter = prefs().getLong("lock_after", 0L) // 0 = ekran kapanınca/arka plana alınca hemen
        val expired = lastPause == 0L || System.currentTimeMillis() - lastPause >= lockAfter
        if (saved == null || (unlockedThisSession && !expired)) { showPermissions(); return }
        unlockedThisSession = false
        if (prefs().getBoolean("biometric", false) && canUseBiometric()) showBiometric(saved) else showPinScreen(saved)
    }

    private fun showPinScreen(saved: String) {
        val r = root ?: return
        r.removeAllViews()
        val pad = (resources.displayMetrics.density * 20).toInt()
        val box = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad * 6, pad, pad); gravity = Gravity.CENTER_HORIZONTAL }
        box.addView(TextView(this).apply { text = "indelibleID"; textSize = 22f; gravity = Gravity.CENTER })
        val input = android.widget.EditText(this).apply {
            inputType = android.text.InputType.TYPE_CLASS_NUMBER or android.text.InputType.TYPE_NUMBER_VARIATION_PASSWORD
            hint = "PIN"
            gravity = Gravity.CENTER
        }
        val err = TextView(this).apply { setTextColor(android.graphics.Color.RED); gravity = Gravity.CENTER }
        box.addView(input)
        box.addView(err)
        box.addView(Button(this).apply {
            text = "Aç"
            setOnClickListener {
                if (hash(input.text.toString()) == saved) { unlockedThisSession = true; showPermissions() }
                else err.text = "Yanlış PIN"
            }
        })
        if (prefs().getBoolean("biometric", false) && canUseBiometric())
            box.addView(Button(this).apply { text = "Parmak izi / yüz ile aç"; setOnClickListener { showBiometric(saved) } })
        r.addView(box)
    }

    private fun isRooted(): Boolean {
        val paths = listOf("/sbin/su", "/system/bin/su", "/system/xbin/su", "/data/local/su",
            "/data/local/xbin/su", "/data/local/bin/su", "/system/sd/xbin/su", "/system/bin/failsafe/su")
        if (paths.any { java.io.File(it).exists() }) return true
        if (Build.TAGS?.contains("test-keys") == true) return true
        return try {
            Runtime.getRuntime().exec(arrayOf("which", "su")).inputStream.bufferedReader().readLine() != null
        } catch (e: Exception) { false }
    }

    private fun checkSignature(): Boolean {
        return try {
            val info = packageManager.getPackageInfo(packageName, android.content.pm.PackageManager.GET_SIGNATURES)
            @Suppress("DEPRECATION") val sig = info.signatures?.firstOrNull() ?: return true
            val current = java.security.MessageDigest.getInstance("SHA-256").digest(sig.toByteArray()).joinToString("") { "%02x".format(it) }
            val known = prefs().getString("sig", null)
            if (known == null) { prefs().edit().putString("sig", current).apply(); true } else known == current
        } catch (e: Exception) { true }
    }

    private fun hash(s: String): String {
        val d = java.security.MessageDigest.getInstance("SHA-256").digest(s.toByteArray())
        return d.joinToString("") { "%02x".format(it) }
    }

    override fun onPause() {
        super.onPause()
        lastPause = System.currentTimeMillis()
    }

    override fun onResume() {
        super.onResume()
        val saved = prefs().getString("pin", null)
        val lockAfter = prefs().getLong("lock_after", 0L)
        val expired = lastPause != 0L && System.currentTimeMillis() - lastPause >= lockAfter
        if (page == null || (saved != null && (!unlockedThisSession || expired))) showLockOrContinue()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val p = page
        if (p == null) { super.onBackPressed(); return }
        p.evaluateJavascript("window.goBack ? goBack() : false") { if (it != "true") finish() }
    }
}
