package com.openui.compose

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler

/** A LocalUriHandler that records instead of opening: tests must never reach the desktop's real browser. */
internal class RecordingUriHandler : UriHandler {
    val opened = ArrayList<String>()
    override fun openUri(uri: String) { opened.add(uri) }
}

/** [content] with a [RecordingUriHandler] as its LocalUriHandler. */
@Composable
internal fun NoBrowser(handler: UriHandler = RecordingUriHandler(), content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalUriHandler provides handler, content = content)
