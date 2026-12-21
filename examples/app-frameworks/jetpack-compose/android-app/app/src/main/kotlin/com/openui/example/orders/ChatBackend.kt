package com.openui.example.orders

import com.openui.lang.OpenUIArray
import com.openui.lang.OpenUIObject
import com.openui.lang.OpenUIValue
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.job

/**
 * The backend's chat route. `10.0.2.2` is the host machine seen from the Android emulator; on a
 * device, use your computer's LAN address and allow it in `res/xml/network_security_config.xml`.
 */
const val BACKEND_URL = "http://10.0.2.2:3000/api/chat"

/** One turn of the conversation as the backend reads it: assistant turns are their OpenUI Lang. */
data class ChatTurn(val role: String, val content: String)

/** Where replies come from: the history in, the reply's text out as the model writes it. */
fun interface ChatBackend {
    /** The reply to [history], as pieces of text. Fails with an [IOException] the chat shows. */
    fun reply(history: List<ChatTurn>): Flow<String>
}

/**
 * The example's Next.js backend: POSTs `{"messages": [{role, content}, ...]}` and reads its SSE
 * frames, `data: {"delta": "..."}` then `data: {"done": true}`, or `data: {"error": "..."}`.
 * Cancelling the collector closes the connection.
 */
class SseChatBackend(private val url: String = BACKEND_URL) : ChatBackend {
    override fun reply(history: List<ChatTurn>): Flow<String> = flow {
        val connection = URL(url).openConnection() as HttpURLConnection
        val closeOnCancel = currentCoroutineContext().job.invokeOnCompletion { connection.disconnect() }
        try {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json")
            connection.setRequestProperty("Accept", "text/event-stream")
            connection.outputStream.use { it.write(requestBody(history).toByteArray()) }
            val status = connection.responseCode
            if (status !in 200..299) {
                // The route answers a failure before streaming as JSON: {"error": "..."}.
                val body = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                val reason = runCatching { (OpenUIValue.fromJson(body) as? OpenUIObject)?.get("error")?.stringOrNull() }.getOrNull()
                throw IOException(reason ?: "HTTP $status")
            }
            connection.inputStream.bufferedReader().useLines { lines ->
                for (line in lines) {
                    if (!line.startsWith("data:")) continue
                    val frame = OpenUIValue.fromJson(line.removePrefix("data:").trim()) as? OpenUIObject ?: continue
                    frame["error"]?.let { throw IOException(it.toJsString()) }
                    if (frame["done"]?.boolOrNull() == true) return@useLines
                    frame["delta"]?.stringOrNull()?.let { emit(it) }
                }
            }
        } finally {
            closeOnCancel.dispose()
            connection.disconnect()
        }
    }.flowOn(Dispatchers.IO)

    private fun requestBody(history: List<ChatTurn>): String = OpenUIObject.of(
        "messages" to OpenUIArray(
            history.map { OpenUIObject.of("role" to OpenUIValue.of(it.role), "content" to OpenUIValue.of(it.content)) },
        ),
    ).toJson()
}
