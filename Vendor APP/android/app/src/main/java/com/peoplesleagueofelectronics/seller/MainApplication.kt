package com.peoplesleagueofelectronics.seller

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Voice search and invoice printing (AppPackage.kt).
          add(AppPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    createChannels()
    loadReactNative(this)
  }

  /**
   * "general" is where every push lands (firebase.json sets it as FCM's
   * default): orders, returns, chats, RFQs, offers. Created up front so it
   * exists even when a push arrives before the JS side has ever run.
   */
  private fun createChannels() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = getSystemService(NotificationManager::class.java) ?: return
    if (nm.getNotificationChannel("general") == null) {
      nm.createNotificationChannel(
        NotificationChannel("general", "Updates", NotificationManager.IMPORTANCE_HIGH).apply {
          description = "Orders, returns, messages, quotes and offers"
        }
      )
    }
  }
}
