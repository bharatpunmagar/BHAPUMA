package com.bhapuma.roshni

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

  private lateinit var webView: WebView
  private var filePathCallback: ValueCallback<Array<Uri>>? = null
  private var pendingWebPermissionRequest: PermissionRequest? = null

  private val companionPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
      // Non-mic companion permissions recorded once; never nags repeatedly
    }

  private val onDemandMediaPermissionLauncher =
    registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
      val req = pendingWebPermissionRequest ?: return@registerForActivityResult
      pendingWebPermissionRequest = null
      val grantedResources =
        req.resources.filter { res ->
          when (res) {
            PermissionRequest.RESOURCE_AUDIO_CAPTURE ->
              results[Manifest.permission.RECORD_AUDIO] == true ||
                ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
            PermissionRequest.RESOURCE_VIDEO_CAPTURE ->
              results[Manifest.permission.CAMERA] == true ||
                ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
            else -> true
          }
        }
      if (grantedResources.isNotEmpty()) {
        req.grant(grantedResources.toTypedArray())
      } else {
        req.deny()
      }
    }

  private val filePickerLauncher =
    registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
      val callback = filePathCallback
      filePathCallback = null
      if (callback == null) return@registerForActivityResult

      val uris: Array<Uri>? =
        if (result.resultCode == Activity.RESULT_OK) {
          val data = result.data
          when {
            data?.clipData != null -> {
              Array(data.clipData!!.itemCount) { idx -> data.clipData!!.getItemAt(idx).uri }
            }
            data?.data != null -> arrayOf(data.data!!)
            else -> null
          }
        } else {
          null
        }
      callback.onReceiveValue(uris)
    }

  @SuppressLint("SetJavaScriptEnabled")
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    enforceMediaAudioStream()

    webView = WebView(this)
    setContentView(webView)

    val settings = webView.settings
    settings.javaScriptEnabled = true
    settings.domStorageEnabled = true
    settings.databaseEnabled = true
    settings.allowFileAccess = true
    settings.mediaPlaybackRequiresUserGesture = false
    settings.setGeolocationEnabled(true)
    settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
    settings.cacheMode =
      if (isNetworkAvailable()) WebSettings.LOAD_DEFAULT else WebSettings.LOAD_CACHE_ELSE_NETWORK
    settings.userAgentString = "${settings.userAgentString} ROSHNI-BHAPUMA/5.3.0"

    webView.addJavascriptInterface(BhapumaJsBridge(), "BhapumaNativeBridge")

    webView.webViewClient =
      object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
          val uri = request?.url ?: return false
          val scheme = uri.scheme?.lowercase() ?: ""
          val host = uri.host?.lowercase() ?: ""

          val isExternalAction =
            scheme == "tel" ||
              scheme == "sms" ||
              scheme == "mailto" ||
              scheme == "intent" ||
              host.contains("wa.me") ||
              host.contains("whatsapp.com") ||
              host.contains("youtube.com") ||
              host.contains("youtu.be") ||
              host.contains("maps.google.com")

          if (isExternalAction) {
            return try {
              startActivity(Intent(Intent.ACTION_VIEW, uri))
              true
            } catch (_: Exception) {
              false
            }
          }
          return false
        }

        override fun onReceivedError(
          view: WebView?,
          request: WebResourceRequest?,
          error: WebResourceError?
        ) {
          if (request?.isForMainFrame == true) {
            val retryUrl = BuildConfig.ROSHNI_APP_URL
            val offlineHtml =
              """
              <!doctype html>
              <html>
              <body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:sans-serif;background:#e2ebf8;color:#0f172a;padding:24px;text-align:center;">
                <h2 style="margin-bottom:8px;">BHAPUMA</h2>
                <p style="font-size:14px;color:#475569;max-width:300px;margin-bottom:20px;">
                  इन्टरनेट जडान छैन। अफलाइन ब्याट्री, समय र सिस्टम भ्वाइस अलर्ट चलिरहेका छन्। अनलाइन भएपछि तल थिच्नुहोस्।
                </p>
                <a href="$retryUrl" style="background:#2563eb;color:#fff;padding:12px 24px;border-radius:999px;text-decoration:none;font-weight:bold;">
                  पुनः खोल्नुहोस् (Retry BHAPUMA)
                </a>
              </body>
              </html>
              """.trimIndent()
            view?.loadDataWithBaseURL(null, offlineHtml, "text/html", "UTF-8", null)
          }
        }
      }

    webView.webChromeClient =
      object : WebChromeClient() {
        override fun onPermissionRequest(request: PermissionRequest?) {
          request ?: return
          runOnUiThread {
            val missing = mutableListOf<String>()
            if (
              request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE) &&
                ContextCompat.checkSelfPermission(
                  this@MainActivity,
                  Manifest.permission.RECORD_AUDIO
                ) != PackageManager.PERMISSION_GRANTED
            ) {
              missing.add(Manifest.permission.RECORD_AUDIO)
            }
            if (
              request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE) &&
                ContextCompat.checkSelfPermission(
                  this@MainActivity,
                  Manifest.permission.CAMERA
                ) != PackageManager.PERMISSION_GRANTED
            ) {
              missing.add(Manifest.permission.CAMERA)
            }

            if (missing.isEmpty()) {
              try {
                request.grant(request.resources)
              } catch (_: Exception) {
                request.deny()
              }
            } else {
              // Request Mic / Camera only on demand when explicitly triggered in the WebView
              pendingWebPermissionRequest?.deny()
              pendingWebPermissionRequest = request
              onDemandMediaPermissionLauncher.launch(missing.toTypedArray())
            }
          }
        }

        override fun onGeolocationPermissionsShowPrompt(
          origin: String?,
          callback: GeolocationPermissions.Callback?
        ) {
          callback?.invoke(origin, true, false)
        }

        override fun onShowFileChooser(
          webView: WebView?,
          filePathCallback: ValueCallback<Array<Uri>>?,
          fileChooserParams: FileChooserParams?
        ): Boolean {
          this@MainActivity.filePathCallback?.onReceiveValue(null)
          this@MainActivity.filePathCallback = filePathCallback
          return try {
            val intent =
              fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                addCategory(Intent.CATEGORY_OPENABLE)
                type = "*/*"
              }
            filePickerLauncher.launch(intent)
            true
          } catch (_: Exception) {
            this@MainActivity.filePathCallback = null
            false
          }
        }
      }

    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          if (webView.canGoBack()) {
            webView.goBack()
          } else {
            finish()
          }
        }
      }
    )

    // Only start background companion service if setup is already completed (never nag permissions on launch)
    BhapumaCompanionService.startServiceSafe(this)
    webView.loadUrl(BuildConfig.ROSHNI_APP_URL)
  }

  private fun isNetworkAvailable(): Boolean {
    return try {
      val cm = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
      val net = cm.activeNetwork ?: return false
      val caps = cm.getNetworkCapabilities(net) ?: return false
      caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    } catch (_: Exception) {
      false
    }
  }

  /**
   * Requests essential non-microphone companion permissions ONCE during initial setup.
   * Microphone permission is NOT requested here because clock, battery & internet alerts do not need it.
   */
  private fun requestInitialSetupPermissionsOnce() {
    val sp = getSharedPreferences("bhapuma_companion_prefs", MODE_PRIVATE)
    if (sp.getBoolean("initialPermissionsPrompted", false)) {
      return
    }
    sp.edit().putBoolean("initialPermissionsPrompted", true).apply()

    val permissions = mutableListOf<String>()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      if (
        ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) !=
          PackageManager.PERMISSION_GRANTED
      ) {
        permissions.add(Manifest.permission.POST_NOTIFICATIONS)
      }
    }

    if (permissions.isNotEmpty()) {
      companionPermissionLauncher.launch(permissions.toTypedArray())
    }
  }

  private fun isNotificationListenerEnabled(): Boolean {
    val enabledListeners =
      Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: ""
    return enabledListeners.contains(packageName)
  }

  inner class BhapumaJsBridge {
    @JavascriptInterface
    fun syncCompanionConfig(jsonConfig: String) {
      BhapumaCompanionService.saveCompanionPrefsJson(this@MainActivity, jsonConfig)
      BhapumaCompanionService.startServiceSafe(this@MainActivity)
    }

    @JavascriptInterface
    fun requestInitialSetupPermissions() {
      runOnUiThread { requestInitialSetupPermissionsOnce() }
    }

    @JavascriptInterface
    fun speakNepali(text: String) {
      BhapumaCompanionService.speakDirect(this@MainActivity, text, false)
    }

    @JavascriptInterface
    fun speakEnglish(text: String) {
      BhapumaCompanionService.speakDirect(this@MainActivity, text, true)
    }

    @JavascriptInterface
    fun cacheOfflineVoiceClip(phrase: String, audioDataUrl: String) {
      BhapumaCompanionService.saveCachedVoiceClip(this@MainActivity, phrase, audioDataUrl)
    }

    @JavascriptInterface
    fun startBackgroundCompanion() {
      BhapumaCompanionService.startServiceSafe(this@MainActivity)
    }

    @JavascriptInterface
    fun hasNotificationAccess(): Boolean {
      return isNotificationListenerEnabled()
    }

    @JavascriptInterface
    fun openNotificationAccessSettings() {
      runOnUiThread {
        try {
          startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
        } catch (_: Exception) {}
      }
    }
  }

  override fun onResume() {
    super.onResume()
    enforceMediaAudioStream()
    webView.onResume()
  }

  override fun onPause() {
    webView.onPause()
    super.onPause()
  }

  private fun enforceMediaAudioStream() {
    volumeControlStream = AudioManager.STREAM_MUSIC
    try {
      val audioManager = getSystemService(AUDIO_SERVICE) as AudioManager
      audioManager.mode = AudioManager.MODE_NORMAL
    } catch (_: Exception) {
      // ignore OEM restrictions
    }
  }
}
