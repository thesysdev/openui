package com.openui.example.orders

import android.util.Log
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Button
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.openui.compose.OpenUIActionEvent
import com.openui.compose.OpenUIView
import com.openui.compose.rememberOpenUIState

/** The two prompts an empty chat offers, as in the SwiftUI example. */
val Suggestions = listOf(
    "Show my recent orders with a chart of their totals",
    "I want to return something",
)

/**
 * The chat: a top bar, the messages, and the input. [onOpenUrl] opens a link an answer asks for.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(viewModel: ChatViewModel, onOpenUrl: (String) -> Unit, modifier: Modifier = Modifier) {
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val busy = messages.lastOrNull()?.isStreaming == true
    Scaffold(
        modifier = modifier,
        topBar = { CenterAlignedTopAppBar(title = { Text("Orders") }) },
        bottomBar = { Composer(enabled = !busy, onSend = { viewModel.send(it) }) },
    ) { padding ->
        val list = rememberLazyListState()
        // Follow the reply as it streams in. Its view grows a frame after its text (the renderer parses
        // once per frame), so follow it once more after that frame.
        val last = messages.lastOrNull()
        LaunchedEffect(messages.size, last?.text?.length, last?.isStreaming) {
            if (messages.isEmpty()) return@LaunchedEffect
            list.scrollToItem(messages.lastIndex, Int.MAX_VALUE)
            withFrameNanos {}
            list.scrollToItem(messages.lastIndex, Int.MAX_VALUE)
        }
        // An answer also grows with no new text, when a query's results arrive. When the list was at
        // the bottom before the last item grew, keep it there; a list the user scrolled up stays put.
        val lastIndex by rememberUpdatedState(messages.lastIndex)
        LaunchedEffect(list) {
            var atBottom = true
            var lastSize: Pair<Int, Int>? = null
            snapshotFlow { list.layoutInfo.visibleItemsInfo.lastOrNull()?.let { it.index to it.size } to list.canScrollForward }
                .collect { (size, below) ->
                    if (size != lastSize) {
                        lastSize = size
                        if (atBottom && below && lastIndex >= 0) list.scrollToItem(lastIndex, Int.MAX_VALUE)
                    } else {
                        atBottom = !below
                    }
                }
        }
        LazyColumn(
            Modifier.fillMaxSize().padding(padding),
            state = list,
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            if (messages.isEmpty()) {
                items(Suggestions) { suggestion ->
                    SuggestionChip(onClick = { viewModel.send(suggestion) }, label = { Text(suggestion) })
                }
            }
            // Keyed by id, so each message keeps its own view and state.
            items(messages, key = { it.id }) { message ->
                when (message.role) {
                    ChatMessage.Role.User -> UserBubble(message.label ?: message.text)
                    ChatMessage.Role.Assistant -> AssistantMessage(
                        message,
                        onSend = viewModel::send,
                        onOpenUrl = onOpenUrl,
                        onStateChange = { viewModel.saveState(message.id, it) },
                    )
                }
            }
        }
    }
}

@Composable
private fun UserBubble(text: String) {
    Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
        Surface(
            Modifier.widthIn(max = 320.dp),
            shape = MaterialTheme.shapes.large,
            color = MaterialTheme.colorScheme.primaryContainer,
        ) {
            Text(text, Modifier.padding(horizontal = 14.dp, vertical = 10.dp))
        }
    }
}

/** One assistant reply, drawn by Intelligent UI as it streams; a spinner until its first text arrives. */
@Composable
private fun AssistantMessage(
    message: ChatMessage,
    onSend: (text: String, label: String) -> Unit,
    onOpenUrl: (String) -> Unit,
    onStateChange: (json: String) -> Unit,
) {
    // The message's own renderer state: restored from the ViewModel's copy when the view comes back
    // (rotation, or a scroll out of the list and back), saved there on every change.
    val state = rememberOpenUIState(message.savedState)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (message.text.isEmpty() && message.isStreaming) {
            CircularProgressIndicator(Modifier.testTag("loading"))
        } else if (message.text.isNotEmpty()) {
            OpenUIView(
                source = message.text,
                isStreaming = message.isStreaming,
                library = AppLibrary,
                modifier = Modifier.fillMaxWidth(),
                state = state,
                tools = AppTools,   // answers the model's Query("get_orders", ...)
                onAction = { event ->
                    when (event) {
                        is OpenUIActionEvent.ContinueConversation -> {
                            val turn = buildString {
                                append(event.message)
                                event.context?.let { append("\nContext: ${it.toJson()}") }
                                event.formState?.takeIf { it.keys.isNotEmpty() }?.let {
                                    append("\nForm state: ${it.toJson()}")
                                }
                            }
                            onSend(turn, event.humanFriendlyMessage.ifBlank { event.message })
                        }
                        // The renderer opens no link itself: the app does.
                        is OpenUIActionEvent.OpenUrl -> onOpenUrl(event.url)
                        is OpenUIActionEvent.Custom -> Log.i(TAG, "custom action ${event.name} ${event.params.toJson()}")
                    }
                },
                onError = { errors -> errors.forEach { Log.w(TAG, "${it.code.wire} [${it.source}] ${it.message}") } },
                onStateUpdate = { onStateChange(state.toJson()) },
            )
        }
        message.error?.let { reason ->
            Text(
                "Couldn't get a reply: $reason",
                Modifier.testTag("reply-error"),
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

/** The text box and Send. Send is off while a reply streams, so a second turn can't start by accident. */
@Composable
private fun Composer(enabled: Boolean, onSend: (String) -> Unit) {
    var draft by rememberSaveable { mutableStateOf("") }
    Surface(tonalElevation = 3.dp) {
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            OutlinedTextField(
                draft,
                { draft = it },
                Modifier.weight(1f).testTag("input"),
                placeholder = { Text("Ask about your orders") },
                maxLines = 4,
            )
            Button(
                onClick = { onSend(draft); draft = "" },
                enabled = enabled && draft.isNotBlank(),
            ) { Text("Send") }
        }
    }
}

private const val TAG = "OrdersChat"
