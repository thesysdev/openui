package com.openui.example.orders

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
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
                    onOpenUrl = { url ->
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        } catch (_: ActivityNotFoundException) {
                        }
                    },
                )
            }
        }
    }
}
