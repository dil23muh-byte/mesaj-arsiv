package com.indelibleid.nfs

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.io.File

class NotificationService : NotificationListenerService() {
    private var last = ""
    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName != "com.whatsapp" && sbn.packageName != "com.whatsapp.w4b") return
        val n = sbn.notification
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return
        val title = n.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: return
        val text = n.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: return
        if ("$title|$text" == last) return
        last = "$title|$text"
        val dir = File(filesDir, "data").apply { mkdirs() }
        val row = JSONObject().put("title", title).put("text", text).put("time", sbn.postTime)
        File(dir, "notifications.jsonl").appendText(row.toString() + "\n")
    }
}
