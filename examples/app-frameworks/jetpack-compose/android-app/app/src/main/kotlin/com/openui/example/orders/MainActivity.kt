package com.openui.example.orders

import android.content.ActivityNotFoundException
import android.graphics.Color
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.core.net.toUri
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            // Light or dark follows the system until the top bar's switch picks one.
            val system = isSystemInDarkTheme()
            var picked by rememberSaveable { mutableStateOf<Boolean?>(null) }
            val dark = picked ?: system
            // Draws behind the status and navigation bars, with their icons in the app's mode.
            LaunchedEffect(dark) {
                val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { dark }
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
            }
            OrdersTheme(darkTheme = dark) {
                ChatScreen(
                    viewModel = viewModel { ChatViewModel(SseChatBackend()) },
                    onOpenUrl = ::openInCustomTab,
                    topBarActions = { ThemeSwitch(dark, onSwitch = { picked = !dark }) },
                )
            }
        }
    }

    /** Opens a link an answer asks for (an order's tracking page) in a Custom Tab; Back returns to the chat. */
    private fun openInCustomTab(url: String) {
        try {
            CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(this, url.toUri())
        } catch (e: ActivityNotFoundException) {
            Log.w("OrdersChat", "no browser to open $url", e)
        }
    }
}
