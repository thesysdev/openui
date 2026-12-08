package com.openui.example.orders

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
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
                    topBarActions = { ThemeSwitch(dark, onSwitch = { picked = !dark }) },
                )
            }
        }
    }
}
