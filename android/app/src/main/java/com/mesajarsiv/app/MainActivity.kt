package com.mesajarsiv.app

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
        val url = "http://127.0.0.1:3000/?t=" + NodeService.token(this)
        web.webViewClient = object : WebViewClient() {
            override fun onReceivedError(v: WebView, r: android.webkit.WebResourceRequest, e: android.webkit.WebResourceError) {
                if (!r.isForMainFrame) return
                val log = java.io.File(filesDir, "data/log.txt")
                val text = if (log.exists()) log.readText().takeLast(3000) else "Servis henuz baslamadi"
                v.loadDataWithBaseURL(null, "<h3>Sunucu başlatılıyor…</h3><pre style='white-space:pre-wrap'>" +
                    android.text.TextUtils.htmlEncode(text) + "</pre>", "text/html", "utf-8", null)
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
    }
}
