package com.indelibleid.nfs

import android.app.*
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.zip.ZipInputStream

class NodeService : Service() {
    companion object {
        init { System.loadLibrary("node"); System.loadLibrary("node_bridge") }
        private var started = false
        fun token(c: android.content.Context): String {
            val p = c.getSharedPreferences("app", MODE_PRIVATE)
            return p.getString("token", null) ?: UUID.randomUUID().toString().also { p.edit().putString("token", it).apply() }
        }
    }
    private external fun startNode(args: Array<String>): Int
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel("node", "Arşiv servisi", NotificationManager.IMPORTANCE_LOW))
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "node") else Notification.Builder(this)
        startForeground(1, b.setContentTitle("indelibleID çalışıyor").setSmallIcon(android.R.drawable.ic_popup_sync).build())
        if (!started) {
            started = true
            val token = token(this)
            Thread {
                val data = File(filesDir, "data").apply { mkdirs() }
                val log = File(data, "log.txt")
                try {
                    log.writeText("Dosyalar aciliyor...\n")
                    val code = File(filesDir, "backend")
                    unzip(code)
                    log.appendText("Dosyalar acildi, Node baslatiliyor\n")
                    val result = startNode(arrayOf("node", File(code, "boot.js").path, data.path, token, File(getExternalFilesDir(null), "media").apply { mkdirs() }.path))
                    log.appendText("Node kapandi, kod: $result\n")
                } catch (e: Throwable) {
                    log.appendText("HATA: " + e.stackTraceToString())
                }
            }.start()
            getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(
                object : ConnectivityManager.NetworkCallback() {
                    override fun onAvailable(network: Network) {
                        Thread {
                            try {
                                val c = URL("http://127.0.0.1:3000/api/reconnect").openConnection() as HttpURLConnection
                                c.requestMethod = "POST"
                                c.setRequestProperty("Cookie", "t=$token")
                                c.responseCode
                            } catch (_: Exception) {}
                        }.start()
                    }
                })
        }
        return START_STICKY
    }

    private fun unzip(target: File) {
        target.deleteRecursively()
        ZipInputStream(assets.open("backend.zip")).use { zip ->
            generateSequence { zip.nextEntry }.forEach { e ->
                val f = File(target, e.name)
                if (e.isDirectory) f.mkdirs() else { f.parentFile?.mkdirs(); f.outputStream().use { zip.copyTo(it) } }
            }
        }
    }
}
