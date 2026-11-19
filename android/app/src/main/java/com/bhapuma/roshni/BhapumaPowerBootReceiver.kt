package com.bhapuma.roshni

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BhapumaPowerBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context?, intent: Intent?) {
    if (context == null || intent == null) return
    val prefs = BhapumaCompanionService.getCompanionPrefs(context)
    if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled) return

    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> {
        BhapumaCompanionService.startServiceSafe(context)
      }
      Intent.ACTION_POWER_CONNECTED -> {
        val svcIntent =
          Intent(context, BhapumaCompanionService::class.java).apply {
            action = BhapumaCompanionService.ACTION_POWER_EVENT
            putExtra(BhapumaCompanionService.EXTRA_CONNECTED, true)
          }
        BhapumaCompanionService.startServiceSafe(context, svcIntent)
      }
      Intent.ACTION_POWER_DISCONNECTED -> {
        val svcIntent =
          Intent(context, BhapumaCompanionService::class.java).apply {
            action = BhapumaCompanionService.ACTION_POWER_EVENT
            putExtra(BhapumaCompanionService.EXTRA_CONNECTED, false)
          }
        BhapumaCompanionService.startServiceSafe(context, svcIntent)
      }
      Intent.ACTION_BATTERY_LOW -> {
        BhapumaCompanionService.startServiceSafe(context)
      }
    }
  }
}
