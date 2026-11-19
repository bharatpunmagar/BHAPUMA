package com.bhapuma.roshni

import android.app.Notification
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class BhapumaNotificationListenerService : NotificationListenerService() {

  private var lastHandledKey: String = ""
  private var lastHandledAtMs: Long = 0L

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    val pkg = sbn.packageName ?: return
    if (pkg == packageName || pkg == "android" || pkg == "com.android.systemui") return

    val notif = sbn.notification ?: return
    if ((notif.flags and Notification.FLAG_ONGOING_EVENT) != 0) return

    val category = notif.category ?: ""
    val isKnownMessagingApp = KNOWN_MESSAGE_PACKAGES.containsKey(pkg)
    val isMsgCategory =
      category == Notification.CATEGORY_MESSAGE ||
        category == Notification.CATEGORY_SOCIAL ||
        category == Notification.CATEGORY_EMAIL

    if (!isKnownMessagingApp && !isMsgCategory) return

    val dedupKey = "$pkg:${sbn.id}"
    val nowMs = System.currentTimeMillis()
    if (dedupKey == lastHandledKey && nowMs - lastHandledAtMs < 3500L) return
    lastHandledKey = dedupKey
    lastHandledAtMs = nowMs

    val appLabel = KNOWN_MESSAGE_PACKAGES[pkg] ?: resolveAppLabel(pkg)
    BhapumaCompanionService.announcePlatformMessage(applicationContext, appLabel)

    val relay = Intent(ACTION_INCOMING_PLATFORM_MESSAGE).apply {
      setPackage(packageName)
      putExtra(EXTRA_PLATFORM_NAME, appLabel)
    }
    sendBroadcast(relay)
  }

  private fun resolveAppLabel(pkg: String): String {
    return try {
      val info = packageManager.getApplicationInfo(pkg, 0)
      packageManager.getApplicationLabel(info).toString()
    } catch (_: Exception) {
      pkg.substringAfterLast('.')
    }
  }

  companion object {
    const val ACTION_INCOMING_PLATFORM_MESSAGE = "com.bhapuma.roshni.PLATFORM_MESSAGE_RELAY"
    const val EXTRA_PLATFORM_NAME = "platform_name"

    private val KNOWN_MESSAGE_PACKAGES =
      mapOf(
        "com.whatsapp" to "WhatsApp",
        "com.whatsapp.w4b" to "WhatsApp Business",
        "com.facebook.orca" to "Messenger",
        "com.facebook.mlite" to "Messenger Lite",
        "com.instagram.android" to "Instagram",
        "org.telegram.messenger" to "Telegram",
        "com.viber.voip" to "Viber",
        "com.google.android.apps.messaging" to "Messages",
        "com.android.mms" to "SMS",
        "com.samsung.android.messaging" to "Messages",
        "com.google.android.gm" to "Gmail",
        "com.snapchat.android" to "Snapchat",
        "com.discord" to "Discord",
      )
  }
}
