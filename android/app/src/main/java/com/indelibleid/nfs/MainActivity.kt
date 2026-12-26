package com.indelibleid.nfs

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 1)
        val service = Intent(this, NodeService::class.java)
        if (Build.VERSION.SDK_INT >= 26) startForegroundService(service) else startService(service)

        val web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.addJavascriptInterface(Bridge(), "Native")
        val url = "http://127.0.0.1:3000/?t=" + NodeService.token(this)
        web.webViewClient = object : WebViewClient() {
            override fun onReceivedError(v: WebView, r: android.webkit.WebResourceRequest, e: android.webkit.WebResourceError) {
                if (!r.isForMainFrame) return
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

        val button = Button(this)
        button.text = "Bildirim erişimi ver"
        button.setOnClickListener { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; fitsSystemWindows = true }
        root.addView(button)
        root.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        page = web
        access = button
    }

    inner class Bridge {
        @android.webkit.JavascriptInterface
        fun version(): String = packageManager.getPackageInfo(packageName, 0).versionName ?: ""

        @android.webkit.JavascriptInterface
        fun copy(text: String) {
            val cm = getSystemService(android.content.ClipboardManager::class.java)
            cm.setPrimaryClip(android.content.ClipData.newPlainText("indelibleID", text))
        }

        @android.webkit.JavascriptInterface
        fun save(rel: String, name: String): String {
            if (Build.VERSION.SDK_INT >= 30 && !android.os.Environment.isExternalStorageManager()) {
                startActivity(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, android.net.Uri.parse("package:$packageName")))
                return "İzni açıp tekrar dene"
            }
            if (Build.VERSION.SDK_INT < 30 && checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") != 0) {
                requestPermissions(arrayOf("android.permission.WRITE_EXTERNAL_STORAGE"), 2)
                return "İzin verip tekrar dene"
            }
            return try {
                val root = java.io.File(getExternalFilesDir(null), "media").canonicalFile
                val from = java.io.File(root, rel).canonicalFile
                require(from.path.startsWith(root.path + "/"))
                val dir = java.io.File(android.os.Environment.getExternalStorageDirectory(), "indelibleID").apply { mkdirs() }
                val to = java.io.File(dir, java.io.File(name).name)
                from.copyTo(to, true)
                android.media.MediaScannerConnection.scanFile(this@MainActivity, arrayOf(to.path), null, null)
                "Kaydedildi: indelibleID/" + to.name
            } catch (e: Exception) { "Kaydedilemedi" }
        }
    }

    private var page: WebView? = null
    private var access: Button? = null

    override fun onResume() {
        super.onResume()
        val on = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")?.contains(packageName) == true
        access?.visibility = if (on) android.view.View.GONE else android.view.View.VISIBLE
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        page?.evaluateJavascript("window.goBack ? goBack() : false") { if (it != "true") finish() }
    }
}
