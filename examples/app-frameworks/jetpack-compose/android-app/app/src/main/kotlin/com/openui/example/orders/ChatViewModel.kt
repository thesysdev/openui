package com.openui.example.orders

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatMessage(
    val id: Long,
    val role: Role,
    /** What is sent to the backend: the user's turn, or the assistant's OpenUI Lang so far. */
    val text: String,
    /** What a user bubble shows when it differs from [text]. */
    val label: String? = null,
    val isStreaming: Boolean = false,
    /** Why the reply failed, shown in the chat. */
    val error: String? = null,
    /** The assistant message's renderer state (what the reader filled in or changed), as JSON. */
    val savedState: String? = null,
) {
    enum class Role(val wire: String) { User("user"), Assistant("assistant") }
}

/** The conversation, in memory: it survives rotation (the ViewModel does) and nothing is saved to disk. */
class ChatViewModel(private val backend: ChatBackend) : ViewModel() {
    private val _messages = MutableStateFlow(emptyList<ChatMessage>())
    val messages: StateFlow<List<ChatMessage>> = _messages.asStateFlow()
    private var nextId = 0L

    /** True while a reply streams: one turn at a time. */
    val isBusy: Boolean get() = _messages.value.lastOrNull()?.isStreaming == true

    /** Sends a user turn and streams the reply into a new assistant message. Refused while a reply streams. */
    fun send(text: String, label: String? = null) {
        if (text.isBlank() || isBusy) return
        val user = ChatMessage(nextId++, ChatMessage.Role.User, text, label = label)
        val history = (_messages.value + user).filter { it.error == null }.map { ChatTurn(it.role.wire, it.text) }
        val reply = ChatMessage(nextId++, ChatMessage.Role.Assistant, "", isStreaming = true)
        _messages.update { it + user + reply }
        viewModelScope.launch {
            try {
                backend.reply(history).collect { delta -> edit(reply.id) { it.copy(text = it.text + delta) } }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                edit(reply.id) { it.copy(error = e.message ?: e.toString()) }
            } finally {
                edit(reply.id) { it.copy(isStreaming = false) }
            }
        }
    }

    /** Keeps assistant message [id]'s renderer state, so it comes back after rotation or a scroll away. */
    fun saveState(id: Long, json: String) = edit(id) { it.copy(savedState = json) }

    private fun edit(id: Long, change: (ChatMessage) -> ChatMessage) =
        _messages.update { list -> list.map { if (it.id == id) change(it) else it } }
}
