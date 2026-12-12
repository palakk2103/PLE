package com.peoplesleagueofelectronics.seller

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.speech.RecognizerIntent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Voice search — the web's Web Speech API, done the Android way: the system's
 * own "Speak now" prompt (Google speech services). No microphone permission
 * is needed by the app; the system dialog records.
 *
 *   Voice.listen(prompt) → the best transcript, or null when cancelled.
 *   Rejects with code "unavailable" on a phone without speech recognition.
 */
class VoiceModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx), ActivityEventListener {

  private var pending: Promise? = null

  init {
    ctx.addActivityEventListener(this)
  }

  override fun getName() = "Voice"

  @ReactMethod
  fun listen(prompt: String?, promise: Promise) {
    val activity = ctx.currentActivity ?: return promise.reject("no_activity", "App is not in the foreground")
    pending?.resolve(null)
    pending = promise
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
      putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN")
      putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
      if (!prompt.isNullOrBlank()) putExtra(RecognizerIntent.EXTRA_PROMPT, prompt)
    }
    try {
      activity.startActivityForResult(intent, REQUEST)
    } catch (e: ActivityNotFoundException) {
      pending = null
      promise.reject("unavailable", "Voice search is not available on this phone")
    }
  }

  override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
    if (requestCode != REQUEST) return
    val p = pending ?: return
    pending = null
    val text = if (resultCode == Activity.RESULT_OK) {
      data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
    } else null
    p.resolve(text)
  }

  override fun onNewIntent(intent: Intent) {}

  companion object {
    private const val REQUEST = 7421
  }
}
