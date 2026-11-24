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
import android.media.MediaPlayer
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.Calendar
import java.util.Locale

class BhapumaCompanionService : Service(), TextToSpeech.OnInitListener {

  data class PendingSpeech(val text: String, val isEnglish: Boolean, val flushQueue: Boolean = false)

  private var tts: TextToSpeech? = null
  private var ttsReady = false
  private var activeMediaPlayer: MediaPlayer? = null
  private val pendingSpeech = ArrayDeque<PendingSpeech>()
  private val mainHandler = Handler(Looper.getMainLooper())

  private var lastChargingState: Boolean? = null
  private var lastBatteryPercent: Int? = null
  private var fullChargeAnnouncedForCycle = false
  private var lastLowBucket: Int? = null
  private var lastAnnouncedHourKey: String? = null
  private var lastEventMessage: String = ""
  private var lastEventAtMs: Long = 0L

  private var connectivityManager: ConnectivityManager? = null
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private var lastConfirmedOnline: Boolean? = null
  private var pendingNetworkRunnable: Runnable? = null

  private val systemReceiver =
    object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        val action = intent?.action ?: return
        val prefs = getCompanionPrefs(this@BhapumaCompanionService)
        if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled) return

        when (action) {
          Intent.ACTION_POWER_CONNECTED -> {
            val prev = lastChargingState
            val (pct, _) = readBatterySnapshot()
            lastChargingState = true
            lastBatteryPercent = pct
            lastLowBucket = null
            if (pct >= 100) fullChargeAnnouncedForCycle = true
            if (prev != true && prefs.chargerAlerts) {
              speakNepali(formatChargerConnectedNepali(pct))
            }
          }
          Intent.ACTION_POWER_DISCONNECTED -> {
            val prev = lastChargingState
            val (pct, _) = readBatterySnapshot()
            lastChargingState = false
            lastBatteryPercent = pct
            fullChargeAnnouncedForCycle = false
            if (prev != false && prefs.chargerAlerts) {
              speakNepali(formatChargerDisconnectedNepali(pct))
            }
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
            val isBatteryFull =
              status == BatteryManager.BATTERY_STATUS_FULL || (isCharging && pct >= 100)

            val prevCharging = lastChargingState
            val prevPct = lastBatteryPercent
            lastChargingState = isCharging
            lastBatteryPercent = pct

            if (prevCharging != null && prevCharging != isCharging && prefs.chargerAlerts) {
              if (isCharging) {
                lastLowBucket = null
                if (isBatteryFull) fullChargeAnnouncedForCycle = true
                speakNepali(formatChargerConnectedNepali(pct))
              } else {
                fullChargeAnnouncedForCycle = false
                speakNepali(formatChargerDisconnectedNepali(pct))
              }
            }

            if (isCharging && isBatteryFull && !fullChargeAnnouncedForCycle) {
              if (prevCharging == true && (prevPct == null || prevPct < 100)) {
                fullChargeAnnouncedForCycle = true
                if (prefs.batteryFullAlerts) {
                  speakNepali(BATTERY_FULL_NEPALI)
                }
              }
            } else if (!isCharging) {
              fullChargeAnnouncedForCycle = false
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
                speakNepali(formatLowBatteryNepali(pct))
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
                speakNepali("${toNepaliWord(h12)} बज्यो।")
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

    val (initialPct, initialCharging) = readBatterySnapshot()
    lastChargingState = initialCharging
    lastBatteryPercent = initialPct
    if (initialCharging && initialPct >= 100) {
      fullChargeAnnouncedForCycle = true
    }

    val filter =
      IntentFilter().apply {
        addAction(Intent.ACTION_POWER_CONNECTED)
        addAction(Intent.ACTION_POWER_DISCONNECTED)
        addAction(Intent.ACTION_BATTERY_CHANGED)
        addAction(Intent.ACTION_TIME_TICK)
      }
    ContextCompat.registerReceiver(this, systemReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
    registerConnectivityMonitor()
  }

  private fun registerConnectivityMonitor() {
    try {
      val cm = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
      connectivityManager = cm
      lastConfirmedOnline = queryOnlineState(cm)

      val cb =
        object : ConnectivityManager.NetworkCallback() {
          override fun onAvailable(network: Network) {
            scheduleConnectivityEvaluation()
          }

          override fun onLost(network: Network) {
            scheduleConnectivityEvaluation()
          }

          override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
            scheduleConnectivityEvaluation()
          }
        }
      networkCallback = cb
      val req =
        NetworkRequest.Builder()
          .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
          .build()
      cm.registerNetworkCallback(req, cb)
    } catch (_: Exception) {
      // Ignore restricted connectivity access on older ROMs
    }
  }

  private fun scheduleConnectivityEvaluation() {
    pendingNetworkRunnable?.let { mainHandler.removeCallbacks(it) }
    val r = Runnable {
      val cm = connectivityManager ?: return@Runnable
      val prefs = getCompanionPrefs(this@BhapumaCompanionService)
      val nextOnline = queryOnlineState(cm)
      val prevOnline = lastConfirmedOnline
      lastConfirmedOnline = nextOnline
      if (!prefs.aiSetupCompleted || !prefs.backgroundEnabled || !prefs.connectivityAlerts) {
        return@Runnable
      }
      if (prevOnline != null && prevOnline != nextOnline) {
        if (nextOnline) {
          speakNepali(INTERNET_CONNECTED_NEPALI)
        } else {
          speakNepali(INTERNET_DISCONNECTED_NEPALI)
        }
      }
    }
    pendingNetworkRunnable = r
    mainHandler.postDelayed(r, 1200L)
  }

  private fun queryOnlineState(cm: ConnectivityManager): Boolean {
    return try {
      val active = cm.activeNetwork ?: return false
      val caps = cm.getNetworkCapabilities(active) ?: return false
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    } catch (_: Exception) {
      false
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP_SPEAK -> {
        pendingSpeech.clear()
        stopActiveAudioAndTts()
      }
      ACTION_SPEAK_TEXT -> {
        val text = intent.getStringExtra(EXTRA_SPEAK_TEXT)?.trim()
        val isEnglish = intent.getBooleanExtra(EXTRA_IS_ENGLISH, false)
        val flushQueue = intent.getBooleanExtra(EXTRA_FLUSH, false)
        if (!text.isNullOrEmpty()) speakNepali(text, isEnglish, flushQueue)
      }
      ACTION_POWER_EVENT -> {
        val prefs = getCompanionPrefs(this)
        if (prefs.aiSetupCompleted && prefs.backgroundEnabled && prefs.chargerAlerts) {
          val connected = intent.getBooleanExtra(EXTRA_CONNECTED, true)
          val prev = lastChargingState
          val (pct, _) = readBatterySnapshot()
          lastChargingState = connected
          lastBatteryPercent = pct
          if (prev != connected) {
            if (connected) {
              lastLowBucket = null
              if (pct >= 100) fullChargeAnnouncedForCycle = true
              speakNepali(formatChargerConnectedNepali(pct))
            } else {
              fullChargeAnnouncedForCycle = false
              speakNepali(formatChargerDisconnectedNepali(pct))
            }
          }
        }
      }
      ACTION_PLATFORM_MESSAGE -> {
        val prefs = getCompanionPrefs(this)
        if (prefs.aiSetupCompleted && prefs.backgroundEnabled && prefs.messageAlerts) {
          val platform = intent.getStringExtra(EXTRA_PLATFORM)?.trim()
          speakNepali(formatPlatformMessageNepali(platform))
        }
      }
    }
    return START_STICKY
  }

  private fun stopActiveAudioAndTts() {
    try {
      activeMediaPlayer?.stop()
    } catch (_: Exception) {}
    try {
      activeMediaPlayer?.release()
    } catch (_: Exception) {}
    activeMediaPlayer = null
    try {
      tts?.stop()
    } catch (_: Exception) {}
    isSpeakingNowState = false
  }

  override fun onInit(status: Int) {
    if (status == TextToSpeech.SUCCESS) {
      selectBestNepaliVoice()
      tts?.setPitch(1.0f)
      tts?.setSpeechRate(0.95f)
      tts?.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      tts?.setOnUtteranceProgressListener(
        object : UtteranceProgressListener() {
          override fun onStart(utteranceId: String?) {
            isSpeakingNowState = true
          }

          override fun onDone(utteranceId: String?) {
            isSpeakingNowState = false
          }

          @Deprecated("Deprecated in Java")
          override fun onError(utteranceId: String?) {
            isSpeakingNowState = false
          }

          override fun onError(utteranceId: String?, errorCode: Int) {
            isSpeakingNowState = false
          }

          override fun onStop(utteranceId: String?, interrupted: Boolean) {
            isSpeakingNowState = false
          }
        }
      )
      ttsReady = true
      while (pendingSpeech.isNotEmpty()) {
        val next = pendingSpeech.removeFirst()
        speakNow(next.text, next.isEnglish, next.flushQueue)
      }
    }
  }

  private fun isCurrentlyOnline(): Boolean {
    val cached = lastConfirmedOnline
    if (cached != null) return cached
    val cm = connectivityManager ?: (getSystemService(CONNECTIVITY_SERVICE) as? ConnectivityManager) ?: return false
    return queryOnlineState(cm)
  }

  private fun selectVoiceForLanguage(isEnglish: Boolean) {
    if (isEnglish) {
      selectBestEnglishVoice()
    } else {
      selectBestNepaliVoice()
    }
  }

  private fun selectBestEnglishVoice() {
    val engine = tts ?: return
    val online = isCurrentlyOnline()
    val voices = try {
      engine.voices?.toList() ?: emptyList()
    } catch (_: Exception) {
      emptyList()
    }
    val scoreEnglish = { v: Voice ->
      val lang = v.locale?.toLanguageTag()?.lowercase(Locale.ROOT) ?: ""
      val baseLang = v.locale?.language?.lowercase(Locale.ROOT) ?: ""
      val name = v.name.lowercase(Locale.ROOT)
      if (baseLang != "en" && !lang.startsWith("en")) {
        0
      } else {
        var score = if (lang.startsWith("en-us") || lang.startsWith("en-gb")) 90 else 65
        if (name.contains("espeak") || name.contains("pico") || name.contains("svox")) score -= 100
        if (online) {
          if (v.isNetworkConnectionRequired) score += 55
          if (name.contains("network") || name.contains("neural") || name.contains("wavenet")) score += 45
        } else {
          if (!v.isNetworkConnectionRequired) score += 45
          if (name.contains("local") || name.contains("neural")) score += 15
        }
        score +=
          when (v.quality) {
            Voice.QUALITY_VERY_HIGH -> 35
            Voice.QUALITY_HIGH -> 25
            Voice.QUALITY_NORMAL -> 10
            else -> 0
          }
        if (name.contains("female") || name.contains("-f-") || name.contains("tpf") || name.contains("sfg")) {
          score += 8
        }
        score
      }
    }
    val candidates = if (online) voices else voices.filter { !it.isNetworkConnectionRequired }
    val best =
      candidates.maxByOrNull(scoreEnglish)?.takeIf { scoreEnglish(it) > 0 }
        ?: voices.maxByOrNull(scoreEnglish)?.takeIf { scoreEnglish(it) > 0 }
    if (best != null) {
      engine.voice = best
    } else {
      engine.setLanguage(Locale.US)
    }
  }

  private fun selectBestNepaliVoice() {
    val engine = tts ?: return
    val online = isCurrentlyOnline()
    val voices = try {
      engine.voices?.toList() ?: emptyList()
    } catch (_: Exception) {
      emptyList()
    }

    val candidates = if (online) voices else voices.filter { !it.isNetworkConnectionRequired }
    val bestVoice: Voice? =
      candidates
        .maxByOrNull { scoreNepaliVoice(it, online) }
        ?.takeIf { scoreNepaliVoice(it, online) > 0 }
        ?: voices.maxByOrNull { scoreNepaliVoice(it, online) }?.takeIf { scoreNepaliVoice(it, online) > 0 }

    if (bestVoice != null) {
      engine.voice = bestVoice
      return
    }

    val nepal = Locale("ne", "NP")
    val neRes = engine.setLanguage(nepal)
    if (neRes == TextToSpeech.LANG_MISSING_DATA || neRes == TextToSpeech.LANG_NOT_SUPPORTED) {
      engine.setLanguage(Locale("hi", "IN"))
    }
  }

  private fun scoreNepaliVoice(v: Voice, online: Boolean): Int {
    val lang = v.locale?.toLanguageTag()?.lowercase(Locale.ROOT) ?: ""
    val baseLang = v.locale?.language?.lowercase(Locale.ROOT) ?: ""
    val name = v.name.lowercase(Locale.ROOT)
    var score =
      when {
        baseLang == "ne" || lang.startsWith("ne") -> 110
        baseLang == "hi" || lang.startsWith("hi") -> 75
        else -> 0
      }
    if (score == 0) return 0
    if (name.contains("espeak") || name.contains("pico") || name.contains("svox")) {
      score -= 100
    }
    if (online) {
      if (v.isNetworkConnectionRequired) score += 55
      if (name.contains("network") || name.contains("neural") || name.contains("wavenet")) score += 45
    } else {
      if (!v.isNetworkConnectionRequired) score += 45
      if (name.contains("local") || name.contains("neural")) score += 15
    }
    score +=
      when (v.quality) {
        Voice.QUALITY_VERY_HIGH -> 35
        Voice.QUALITY_HIGH -> 25
        Voice.QUALITY_NORMAL -> 10
        else -> 0
      }
    if (name.contains("female") || name.contains("-f-") || name.contains("-c-")) {
      score += 8
    }
    return score
  }

  private fun speakNepali(text: String, isEnglish: Boolean = false, flushQueue: Boolean = false) {
    val clean = text.trim()
    if (clean.isEmpty()) return

    val now = System.currentTimeMillis()
    if (!flushQueue && clean == lastEventMessage && now - lastEventAtMs < 3500L) {
      return
    }
    lastEventMessage = clean
    lastEventAtMs = now

    if (flushQueue) {
      stopActiveAudioAndTts()
    }

    if (tryPlayBundledOrCachedWav(clean)) {
      return
    }

    if (!ttsReady) {
      if (pendingSpeech.size < 8) pendingSpeech.addLast(PendingSpeech(clean, isEnglish, flushQueue))
      return
    }
    speakNow(clean, isEnglish, flushQueue)
  }

  private fun bundledAssetPathForPhrase(phrase: String): String? {
    return when (phrase.trim()) {
      BATTERY_FULL_NEPALI -> "web/assets/voice/battery_full_ne.wav"
      INTERNET_CONNECTED_NEPALI -> "web/assets/voice/net_on_ne.wav"
      INTERNET_DISCONNECTED_NEPALI -> "web/assets/voice/net_off_ne.wav"
      "Mic activated" -> "web/assets/voice/cue_on_female.wav"
      "Mic deactivated" -> "web/assets/voice/cue_off_female.wav"
      "नमस्ते हजुर, म भापुमा एआई तयार छु।" -> "web/assets/voice/welcome_ne.wav"
      else -> null
    }
  }

  private fun tryPlayBundledOrCachedWav(phrase: String): Boolean {
    val bundledAsset = bundledAssetPathForPhrase(phrase)
    if (bundledAsset != null) {
      try {
        val afd = assets.openFd(bundledAsset)
        activeMediaPlayer?.release()
        val mp = MediaPlayer()
        mp.setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        )
        mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
        afd.close()
        mp.setOnCompletionListener { player ->
          isSpeakingNowState = false
          player.release()
          if (activeMediaPlayer === player) activeMediaPlayer = null
        }
        mp.setOnErrorListener { player, _, _ ->
          isSpeakingNowState = false
          player.release()
          if (activeMediaPlayer === player) activeMediaPlayer = null
          false
        }
        mp.prepare()
        isSpeakingNowState = true
        mp.start()
        activeMediaPlayer = mp
        return true
      } catch (_: Exception) {
        isSpeakingNowState = false
      }
    }

    val file = cachedFileForPhrase(applicationContext, phrase)
    if (!file.exists() || file.length() < 64) return false
    return try {
      activeMediaPlayer?.release()
      val mp = MediaPlayer()
      mp.setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      mp.setDataSource(file.absolutePath)
      mp.setOnCompletionListener { player ->
        isSpeakingNowState = false
        player.release()
        if (activeMediaPlayer === player) activeMediaPlayer = null
      }
      mp.setOnErrorListener { player, _, _ ->
        isSpeakingNowState = false
        player.release()
        if (activeMediaPlayer === player) activeMediaPlayer = null
        false
      }
      mp.prepare()
      isSpeakingNowState = true
      mp.start()
      activeMediaPlayer = mp
      true
    } catch (_: Exception) {
      isSpeakingNowState = false
      false
    }
  }

  private fun speakNow(text: String, isEnglish: Boolean = false, flushQueue: Boolean = false) {
    selectVoiceForLanguage(isEnglish)
    tts?.setPitch(1.0f)
    tts?.setSpeechRate(if (isEnglish) 0.98f else 0.95f)
    val params = Bundle().apply {
      putInt(TextToSpeech.Engine.KEY_PARAM_STREAM, android.media.AudioManager.STREAM_MUSIC)
      putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f)
    }
    val clauses = splitClauses(text)
    if (clauses.isEmpty()) return

    isSpeakingNowState = true
    for (idx in clauses.indices) {
      val (clauseText, pauseMs) = clauses[idx]
      val qMode = if (idx == 0 && flushQueue) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD
      tts?.speak(
        clauseText,
        qMode,
        params,
        "bhapuma_${System.currentTimeMillis()}_$idx"
      )
      if (pauseMs > 0 && idx < clauses.lastIndex) {
        tts?.playSilentUtterance(
          pauseMs,
          TextToSpeech.QUEUE_ADD,
          "bhapuma_pause_${System.currentTimeMillis()}_$idx"
        )
      }
    }
  }

  private fun splitClauses(text: String): List<Pair<String, Long>> {
    val out = mutableListOf<Pair<String, Long>>()
    val regex = Regex("[^।,.!?]+[।,.!?]?")
    for (match in regex.findAll(text)) {
      val chunk = match.value.trim()
      if (chunk.isEmpty()) continue
      val pause =
        when {
          chunk.endsWith(",") -> 165L
          chunk.endsWith("।") || chunk.endsWith(".") || chunk.endsWith("!") || chunk.endsWith("?") -> 240L
          else -> 120L
        }
      out.add(chunk to pause)
    }
    return out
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
          description =
            "Free offline Nepali voice alerts for clock, battery, internet status, and messages."
          setShowBadge(false)
        }
      val mgr = getSystemService(NotificationManager::class.java)
      mgr?.createNotificationChannel(channel)
    }
  }

  private fun buildForegroundNotification() =
    NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle("BHAPUMA अफलाइन भ्वाइस अलर्ट")
      .setContentText("ब्याट्री, घडी र इन्टरनेट नेपाली भ्वाइस अलर्ट सक्रिय छ (माइक आवश्यक छैन)")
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
    pendingNetworkRunnable?.let { mainHandler.removeCallbacks(it) }
    try {
      networkCallback?.let { connectivityManager?.unregisterNetworkCallback(it) }
    } catch (_: Exception) {}
    try {
      unregisterReceiver(systemReceiver)
    } catch (_: Exception) {}
    activeMediaPlayer?.release()
    activeMediaPlayer = null
    tts?.stop()
    tts?.shutdown()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  data class CompanionPrefs(
    val aiSetupCompleted: Boolean,
    val backgroundEnabled: Boolean,
    val chargerAlerts: Boolean,
    val batteryFullAlerts: Boolean,
    val lowBatteryAlerts: Boolean,
    val lowBatteryThreshold: Int,
    val hourlyTimeAlerts: Boolean,
    val connectivityAlerts: Boolean,
    val messageAlerts: Boolean,
  )

  companion object {
    private const val CHANNEL_ID = "bhapuma_companion_channel"
    private const val NOTIFICATION_ID = 4107
    private const val PREFS_NAME = "bhapuma_companion_prefs"

    @Volatile
    private var isSpeakingNowState: Boolean = false

    const val ACTION_SPEAK_TEXT = "com.bhapuma.roshni.ACTION_SPEAK_TEXT"
    const val ACTION_STOP_SPEAK = "com.bhapuma.roshni.ACTION_STOP_SPEAK"
    const val ACTION_POWER_EVENT = "com.bhapuma.roshni.ACTION_POWER_EVENT"
    const val ACTION_PLATFORM_MESSAGE = "com.bhapuma.roshni.ACTION_PLATFORM_MESSAGE"
    const val EXTRA_SPEAK_TEXT = "extra_speak_text"
    const val EXTRA_IS_ENGLISH = "extra_is_english"
    const val EXTRA_FLUSH = "extra_flush"
    const val EXTRA_CONNECTED = "extra_connected"
    const val EXTRA_PLATFORM = "extra_platform"

    private const val BATTERY_FULL_NEPALI = "मोबाइलको चार्ज पूरा भयो।"
    private const val INTERNET_CONNECTED_NEPALI = "इन्टरनेट जडान भयो।"
    private const val INTERNET_DISCONNECTED_NEPALI = "इन्टरनेट जडान छैन।"

    private val NEPALI_WORDS =
      arrayOf(
        "शून्य", "एक", "दुई", "तीन", "चार", "पाँच", "छ", "सात", "आठ", "नौ",
        "दस", "एघार", "बाह्र", "तेह्र", "चौध", "पन्ध्र", "सोह्र", "सत्र", "अठार", "उन्नाइस",
        "बीस", "एक्काइस", "बाइस", "तेइस", "चौबीस", "पच्चीस", "छब्बीस", "सत्ताइस", "अठ्ठाइस", "उनान्तीस",
        "तीस", "एकतीस", "बत्तीस", "तेत्तीस", "चौँतीस", "पैंतीस", "छत्तीस", "सैंतीस", "अठतीस", "उनान्चालीस",
        "चालीस", "एकचालीस", "बयालीस", "त्रिचालीस", "चवालीस", "पैंतालीस", "छयालीस", "सतचालीस", "अठचालीस", "उनान्चास",
        "पचास", "एकाउन्न", "बाउन्न", "त्रिपन्न", "चउन्न", "पचपन्न", "छपन्न", "सन्ताउन्न", "अन्ठाउन्न", "उनान्साठी",
        "साठी", "एकसट्ठी", "बयसट्ठी", "त्रिसट्ठी", "चौँसट्ठी", "पैंसट्ठी", "छयसट्ठी", "सतसट्ठी", "अठसट्ठी", "उनान्सत्तर",
        "सत्तरी", "एकहत्तर", "बहत्तर", "त्रिहत्तर", "चौरहत्तर", "पचहत्तर", "छयहत्तर", "सतहत्तर", "अठहत्तर", "उनासी",
        "अस्सी", "एकासी", "बयासी", "त्रियासी", "चौरासी", "पचासी", "छयासी", "सतासी", "अठासी", "उनानब्बे",
        "नब्बे", "एकानब्बे", "बयानब्बे", "त्रियानब्बे", "चौरानब्बे", "पन्चानब्बे", "छयानब्बे", "सन्तानब्बे", "अन्ठानब्बे", "उनान्सय",
        "सय",
      )

    fun toNepaliWord(value: Int): String {
      val clamped = value.coerceIn(0, 100)
      return NEPALI_WORDS[clamped]
    }

    fun formatChargerConnectedNepali(percent: Int): String {
      if (percent >= 100) return BATTERY_FULL_NEPALI
      return "मोबाइल चार्ज हुँदैछ। अहिले ब्याट्री ${toNepaliWord(percent)} प्रतिशत छ।"
    }

    fun formatChargerDisconnectedNepali(percent: Int): String {
      return "चार्जर निकालियो। अहिले ब्याट्री ${toNepaliWord(percent)} प्रतिशत छ।"
    }

    fun formatLowBatteryNepali(percent: Int): String {
      return "मोबाइलको ब्याट्री कम भयो, ${toNepaliWord(percent)} प्रतिशत मात्र बाँकी छ। कृपया चार्जर जोड्नुहोला।"
    }

    fun formatPlatformMessageNepali(platform: String?): String {
      val cleaned = platform?.trim().orEmpty()
      if (cleaned.isEmpty()) return "नयाँ सन्देश आएको छ।"
      val localized =
        when (cleaned.lowercase(Locale.ROOT)) {
          "whatsapp", "whatsapp business" -> "व्हाट्सएप"
          "messenger", "messenger lite" -> "मेसेन्जर"
          "facebook" -> "फेसबुक"
          "instagram" -> "इन्स्टाग्राम"
          "telegram" -> "टेलिग्राम"
          "viber" -> "भाइबर"
          "gmail" -> "जिमेल"
          "messages", "sms" -> "मेसेज"
          else -> cleaned
        }
      return "${localized}मा नयाँ सन्देश आएको छ।"
    }

    private fun cachedFileForPhrase(context: Context, phrase: String): File {
      val dir = File(context.filesDir, "offline_voice_cache")
      if (!dir.exists()) dir.mkdirs()
      val digest = MessageDigest.getInstance("SHA-256").digest(phrase.toByteArray(Charsets.UTF_8))
      val hex = digest.joinToString("") { "%02x".format(it) }.take(24)
      return File(dir, "$hex.wav")
    }

    fun saveCachedVoiceClip(context: Context, phrase: String, audioDataUrl: String) {
      val commaIdx = audioDataUrl.indexOf(',')
      if (commaIdx == -1 || !audioDataUrl.startsWith("data:audio/")) return
      try {
        val bytes = Base64.decode(audioDataUrl.substring(commaIdx + 1), Base64.DEFAULT)
        if (bytes.size > 44) {
          cachedFileForPhrase(context, phrase.trim()).writeBytes(bytes)
        }
      } catch (_: Exception) {}
    }

    fun saveCompanionPrefsJson(context: Context, jsonStr: String) {
      try {
        val obj = JSONObject(jsonStr)
        context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit().apply {
          putBoolean("aiSetupCompleted", obj.optBoolean("aiSetupCompleted", false))
          putBoolean("backgroundEnabled", obj.optBoolean("backgroundCompanionEnabled", true))
          putBoolean("chargerAlerts", obj.optBoolean("chargerVoiceAlerts", true))
          putBoolean("batteryFullAlerts", obj.optBoolean("batteryFullAlerts", true))
          putBoolean("lowBatteryAlerts", obj.optBoolean("lowBatteryAlerts", true))
          putInt("lowBatteryThreshold", obj.optInt("lowBatteryThreshold", 20))
          putBoolean("hourlyTimeAlerts", obj.optBoolean("hourlyTimeAlerts", true))
          putBoolean("connectivityAlerts", obj.optBoolean("connectivityAlerts", true))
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
        batteryFullAlerts = sp.getBoolean("batteryFullAlerts", true),
        lowBatteryAlerts = sp.getBoolean("lowBatteryAlerts", true),
        lowBatteryThreshold = sp.getInt("lowBatteryThreshold", 20),
        hourlyTimeAlerts = sp.getBoolean("hourlyTimeAlerts", true),
        connectivityAlerts = sp.getBoolean("connectivityAlerts", true),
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

    fun isSpeakingNow(): Boolean {
      return isSpeakingNowState
    }

    fun stopSpeaking(context: Context) {
      isSpeakingNowState = false
      val svcIntent =
        Intent(context, BhapumaCompanionService::class.java).apply {
          action = ACTION_STOP_SPEAK
        }
      try {
        ContextCompat.startForegroundService(context, svcIntent)
      } catch (_: Exception) {}
    }

    fun speakDirect(
      context: Context,
      text: String,
      isEnglish: Boolean = false,
      flushQueue: Boolean = true
    ) {
      val svcIntent =
        Intent(context, BhapumaCompanionService::class.java).apply {
          action = ACTION_SPEAK_TEXT
          putExtra(EXTRA_SPEAK_TEXT, text)
          putExtra(EXTRA_IS_ENGLISH, isEnglish)
          putExtra(EXTRA_FLUSH, flushQueue)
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
