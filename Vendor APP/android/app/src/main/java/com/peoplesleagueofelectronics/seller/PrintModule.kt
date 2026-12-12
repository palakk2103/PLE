package com.peoplesleagueofelectronics.seller

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

/**
 * Print an HTML page with Android's own print dialog — which offers "Save as
 * PDF". The app's counterpart of the web's `window.print()` (invoices and
 * order documents):
 *
 *   Print.html(html, jobName) → resolves once the dialog is open.
 *
 * The page renders in an off-screen WebView; images load from their URLs.
 */
class PrintModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

  override fun getName() = "Print"

  // Held until the print job has taken its adapter, or the WebView is collected mid-render.
  private var webView: WebView? = null

  @ReactMethod
  fun html(html: String, jobName: String?, promise: Promise) {
    val activity = ctx.currentActivity ?: return promise.reject("no_activity", "App is not in the foreground")
    UiThreadUtil.runOnUiThread {
      try {
        val view = WebView(activity)
        webView = view
        view.webViewClient = object : WebViewClient() {
          override fun onPageFinished(v: WebView, url: String?) {
            val name = jobName?.takeIf { it.isNotBlank() } ?: "PLE"
            val pm = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
            pm.print(
              name,
              v.createPrintDocumentAdapter(name),
              PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build(),
            )
            webView = null
            promise.resolve(true)
          }
        }
        view.loadDataWithBaseURL("https://peoplesleagueofelectronics.com/", html, "text/html", "UTF-8", null)
      } catch (e: Exception) {
        webView = null
        promise.reject("print_failed", e.message ?: "Could not open the print dialog")
      }
    }
  }
}
