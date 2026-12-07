package com.openui.example.orders

import android.content.ActivityNotFoundException
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.net.toUri
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Draws behind the status and navigation bars, whose icons follow the system's light or dark
        // setting; the top bar and the input sit under them in the app's own colours.
        enableEdgeToEdge()
        setContent {
            OrdersTheme {
                ChatScreen(
                    viewModel = viewModel { ChatViewModel(SseChatBackend()) },
                    onOpenUrl = ::openInCustomTab,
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
