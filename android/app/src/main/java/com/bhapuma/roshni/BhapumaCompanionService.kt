package com.bhapuma.roshni

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.speech.tts.TextToSpeech
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

class BhapumaCompanionService : Service(), TextToSpeech.OnInitListener {

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private val pendingSpeech = ArrayDeque<String>()

  private var lastChargingState: Boolean? = null
  private var lastLowBucket: Int? = null
  private var lastAnnouncedHourKey: String? = null

  private val systemReceiver =
    object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        val action = intent?.action ?: return
        val prefs = getCompanionPrefs(this@BhapumaCompanionService)
        if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled) return

        when (action) {
          Intent.ACTION_POWER_CONNECTED -> {
            if (!prefs.chargerAlerts) return
            val (pct, _) = readBatterySnapshot()
            lastChargingState = true
            lastLowBucket = null
            speakEnglish("Charger connected. Battery is at $pct percent.")
          }
          Intent.ACTION_POWER_DISCONNECTED -> {
            if (!prefs.chargerAlerts) return
            val (pct, _) = readBatterySnapshot()
            lastChargingState = false
            speakEnglish("Charger disconnected. Battery is at $pct percent.")
          }
          Intent.ACTION_BATTERY_CHANGED -> {
            val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            val isCharging =
              status == BatteryManager.BATTERY_STATUS_CHARGING ||
                status == BatteryManager.BATTERY_STATUS_FULL
            if (level < 0 || scale <= 0) return
            val pct = ((level * 100f) / scale).toInt().coerceIn(0, 100)

            val prev = lastChargingState
            lastChargingState = isCharging
            if (prev != null && prev != isCharging && prefs.chargerAlerts) {
              if (isCharging) {
                lastLowBucket = null
                speakEnglish("Charger connected. Battery is at $pct percent.")
              } else {
                speakEnglish("Charger disconnected. Battery is at $pct percent.")
              }
            }

            if (prefs.lowBatteryAlerts && !isCharging && pct <= prefs.lowBatteryThreshold) {
              val bucket =
                when {
                  pct <= 5 -> 5
                  pct <= 10 -> 10
                  pct <= 15 -> 15
                  else -> prefs.lowBatteryThreshold
                }
              if (lastLowBucket != bucket) {
                lastLowBucket = bucket
                speakEnglish("Battery is low, $pct percent remaining. Please connect the charger.")
              }
            } else if (isCharging || pct > prefs.lowBatteryThreshold) {
              lastLowBucket = null
            }
          }
          Intent.ACTION_TIME_TICK -> {
            if (!prefs.hourlyTimeAlerts) return
            val cal = Calendar.getInstance()
            if (cal.get(Calendar.MINUTE) == 0) {
              val key =
                "${cal.get(Calendar.YEAR)}-${cal.get(Calendar.DAY_OF_YEAR)}-${cal.get(Calendar.HOUR_OF_DAY)}"
              if (lastAnnouncedHourKey != key) {
                lastAnnouncedHourKey = key
                val h24 = cal.get(Calendar.HOUR_OF_DAY)
                val h12 = if (h24 % 12 == 0) 12 else h24 % 12
                speakEnglish("It is $h12 o'clock.")
              }
            }
          }
        }
      }
    }

  override fun onCreate() {
    super.onCreate()
    createNotificationChannel()
    startForeground(NOTIFICATION_ID, buildForegroundNotification())
    tts = TextToSpeech(applicationContext, this)

    val (_, initialCharging) = readBatterySnapshot()
    lastChargingState = initialCharging

    val filter =
      IntentFilter().apply {
        addAction(Intent.ACTION_POWER_CONNECTED)
        addAction(Intent.ACTION_POWER_DISCONNECTED)
        addAction(Intent.ACTION_BATTERY_CHANGED)
        addAction(Intent.ACTION_TIME_TICK)
      }
    ContextCompat.registerReceiver(this, systemReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_SPEAK_TEXT -> {
        val text = intent.getStringExtra(EXTRA_SPEAK_TEXT)?.trim()
        if (!text.isNullOrEmpty()) speakEnglish(text)
      }
      ACTION_POWER_EVENT -> {
        val prefs = getCompanionPrefs(this)
        if (prefs.aiSetupCompleted && prefs.backgroundEnabled && prefs.chargerAlerts) {
          val connected = intent.getBooleanExtra(EXTRA_CONNECTED, true)
          val (pct, _) = readBatterySnapshot()
          if (connected) {
            speakEnglish("Charger connected. Battery is at $pct percent.")
          } else {
            speakEnglish("Charger disconnected. Battery is at $pct percent.")
          }
        }
      }
      ACTION_PLATFORM_MESSAGE -> {
        val prefs = getCompanionPrefs(this)
        if (prefs.aiSetupCompleted && prefs.backgroundEnabled && prefs.messageAlerts) {
          val platform = intent.getStringExtra(EXTRA_PLATFORM)?.trim()
          val msg =
            if (!platform.isNullOrEmpty()) {
              "New message arrived on $platform."
            } else {
              "New message arrived."
            }
          speakEnglish(msg)
        }
      }
    }
    return START_STICKY
  }

  override fun onInit(status: Int) {
    if (status == TextToSpeech.SUCCESS) {
      tts?.language = Locale.US
      tts?.setSpeechRate(0.98f)
      tts?.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      ttsReady = true
      while (pendingSpeech.isNotEmpty()) {
        val next = pendingSpeech.removeFirst()
        speakNow(next)
      }
    }
  }

  private fun speakEnglish(text: String) {
    if (!ttsReady) {
      if (pendingSpeech.size < 8) pendingSpeech.addLast(text)
      return
    }
    speakNow(text)
  }

  private fun speakNow(text: String) {
    val params = Bundle().apply {
      putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, android.media.AudioManager.STREAM_MUSIC)
    }
    tts?.speak(text, TextToSpeech.QUEUE_ADD, params, "bhapuma_${System.currentTimeMillis()}")
  }

  private fun readBatterySnapshot(): Pair<Int, Boolean> {
    val batIntent = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
    val level = batIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
    val scale = batIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
    val status = batIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
    val pct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt().coerceIn(0, 100) else 0
    val charging =
      status == BatteryManager.BATTERY_STATUS_CHARGING ||
        status == BatteryManager.BATTERY_STATUS_FULL
    return pct to charging
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val channel =
        NotificationChannel(
          CHANNEL_ID,
          "BHAPUMA Companion Alerts",
          NotificationManager.IMPORTANCE_LOW
        ).apply {
          description = "Free offline battery, hourly clock, and message voice alerts."
          setShowBadge(false)
        }
      val mgr = getSystemService(NotificationManager::class.java)
      mgr?.createNotificationChannel(channel)
    }
  }

  private fun buildForegroundNotification() =
    NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("BHAPUMA Companion Active")
      .setContentText("Charger, clock & message voice alerts ready (Offline Free)")
      .setSmallIcon(R.drawable.ic_launcher_roshni)
      .setOngoing(true)
      .setContentIntent(
        PendingIntent.getActivity(
          this,
          0,
          Intent(this, MainActivity::class.java),
          PendingIntent.FLAG_IMMUTABLE
        )
      )
      .build()

  override fun onDestroy() {
    try {
      unregisterReceiver(systemReceiver)
    } catch (_: Exception) {}
    tts?.stop()
    tts?.shutdown()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  data class CompanionPrefs(
    val aiSetupCompleted: Boolean,
    val backgroundEnabled: Boolean,
    val chargerAlerts: Boolean,
    val lowBatteryAlerts: Boolean,
    val lowBatteryThreshold: Int,
    val hourlyTimeAlerts: Boolean,
    val messageAlerts: Boolean,
  )

  companion object {
    private const val CHANNEL_ID = "bhapuma_companion_channel"
    private const val NOTIFICATION_ID = 4107
    private const val PREFS_NAME = "bhapuma_companion_prefs"

    const val ACTION_SPEAK_TEXT = "com.bhapuma.roshni.ACTION_SPEAK_TEXT"
    const val ACTION_POWER_EVENT = "com.bhapuma.roshni.ACTION_POWER_EVENT"
    const val ACTION_PLATFORM_MESSAGE = "com.bhapuma.roshni.ACTION_PLATFORM_MESSAGE"
    const val EXTRA_SPEAK_TEXT = "extra_speak_text"
    const val EXTRA_CONNECTED = "extra_connected"
    const val EXTRA_PLATFORM = "extra_platform"

    fun saveCompanionPrefsJson(context: Context, jsonStr: String) {
      try {
        val obj = JSONObject(jsonStr)
        context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().apply {
          putBoolean("aiSetupCompleted", obj.optBoolean("aiSetupCompleted", false))
          putBoolean("backgroundEnabled", obj.optBoolean("backgroundCompanionEnabled", true))
          putBoolean("chargerAlerts", obj.optBoolean("chargerVoiceAlerts", true))
          putBoolean("lowBatteryAlerts", obj.optBoolean("lowBatteryAlerts", true))
          putInt("lowBatteryThreshold", obj.optInt("lowBatteryThreshold", 20))
          putBoolean("hourlyTimeAlerts", obj.optBoolean("hourlyTimeAlerts", true))
          putBoolean("messageAlerts", obj.optBoolean("messageArrivalAlerts", true))
          apply()
        }
      } catch (_: Exception) {}
    }

    fun getCompanionPrefs(context: Context): CompanionPrefs {
      val sp = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
      return CompanionPrefs(
        aiSetupCompleted = sp.getBoolean("aiSetupCompleted", false),
        backgroundEnabled = sp.getBoolean("backgroundEnabled", true),
        chargerAlerts = sp.getBoolean("chargerAlerts", true),
        lowBatteryAlerts = sp.getBoolean("lowBatteryAlerts", true),
        lowBatteryThreshold = sp.getInt("lowBatteryThreshold", 20),
        hourlyTimeAlerts = sp.getBoolean("hourlyTimeAlerts", true),
        messageAlerts = sp.getBoolean("messageAlerts", true),
      )
    }

    fun startServiceSafe(context: Context, intent: Intent? = null) {
      val prefs = getCompanionPrefs(context)
      if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled) return
      val svcIntent = intent ?: Intent(context, BhapumaCompanionService::class.java)
      try {
        ContextCompat.startForegroundService(context, svcIntent)
      } catch (_: Exception) {}
    }

    fun speakDirect(context: Context, text: String) {
      val svcIntent =
        Intent(context, BhapumaCompanionService::class.java).apply {
          action = ACTION_SPEAK_TEXT
          putExtra(EXTRA_SPEAK_TEXT, text)
        }
      try {
        ContextCompat.startForegroundService(context, svcIntent)
      } catch (_: Exception) {}
    }

    fun announcePlatformMessage(context: Context, platformName: String?) {
      val prefs = getCompanionPrefs(context)
      if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled || !prefs.messageAlerts) return
      val svcIntent =
        Intent(context, BhapumaCompanionService::class.java).apply {
          action = ACTION_PLATFORM_MESSAGE
          putExtra(EXTRA_PLATFORM, platformName ?: "")
        }
      try {
        ContextCompat.startForegroundService(context, svcIntent)
      } catch (_: Exception) {}
    }
  }
}
