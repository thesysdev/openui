// shared/url.ts `webUrl`: an absolute http(s) URL, or null. Upstream asks the browser's URL parser
// (`new URL(value.trim())`) for the protocol and returns the trimmed text itself; this checks what that
// parser checks for the two web schemes: the scheme, the port (at most 65535) and the host (forbidden
// characters, IDNA, IPv4 numbers and IPv6 brackets as the URL Standard reads them). One copy for Link
// and the inline Markdown links.
package com.openui.intelligentui

import androidx.compose.ui.platform.UriHandler
import java.net.IDN
import java.net.URI
import java.net.URLDecoder

/**
 * Opens [url], or does nothing when the device has nothing that opens it (no browser, a scheme no
 * app handles): the platform's handler throws then, and a press on model-written text must never
 * crash the app.
 */
internal fun UriHandler.openOrIgnore(url: String) {
    try {
        openUri(url)
    } catch (_: Exception) {
    }
}

/** [value] trimmed when it is an absolute http or https URL with a valid host; null otherwise. */
internal fun webUrl(value: String): String? {
    val trimmed = JsWhitespace.trim(value)
    return if (webUrlHost(trimmed) != null) trimmed else null
}

/**
 * The host of an absolute http(s) URL as the URL parser gives it (`new URL(href).hostname`: lower-cased,
 * IDNA to ASCII, IPv4 numbers in dotted form); null for anything else.
 */
internal fun webUrlHost(url: String): String? {
    // The URL parser drops tabs and newlines anywhere, and C0 controls and spaces at either end.
    val text = url.filter { it != '\t' && it != '\n' && it != '\r' }.trim { it <= ' ' }
    val colon = text.indexOf(':')
    if (colon <= 0) return null
    val scheme = text.substring(0, colon).lowercase()
    if (scheme != "http" && scheme != "https") return null
    // A special scheme's authority starts after any run of slashes and backslashes; userinfo ends at the last '@'.
    val authority = text.substring(colon + 1).trimStart('/', '\\').takeWhile { it !in "/\\?#" }
    val hostPort = authority.substringAfterLast('@')
    val portIndex = hostPort.indexOf(':', hostPort.indexOf(']') + 1)
    val rawHost = if (portIndex < 0) hostPort else hostPort.substring(0, portIndex)
    val port = if (portIndex < 0) "" else hostPort.substring(portIndex + 1)
    if (port.isNotEmpty() && (port.any { it !in '0'..'9' } || (port.toIntOrNull() ?: 65_536) > 65_535)) return null
    return normalizeHost(rawHost)
}

private fun normalizeHost(raw: String): String? {
    if (raw.startsWith('[')) {
        if (!raw.endsWith(']') || '%' in raw) return null
        return runCatching { URI("http://$raw").host?.lowercase() }.getOrNull()
    }
    val decoded = runCatching { URLDecoder.decode(raw.replace("+", "%2B"), "UTF-8") }.getOrNull() ?: return null
    if (decoded.isEmpty() || decoded.any { it <= ' ' || it == '\u007F' || it in "#/%:?@[\\]<>^|" }) return null
    val host = if (decoded.any { it > '\u007F' }) {
        runCatching { IDN.toASCII(decoded) }.getOrNull() ?: return null
    } else decoded
    if (host.isEmpty() || host.any { it <= ' ' || it == '\u007F' || it in "#/%:?@[\\]<>^|" }) return null
    val parts = host.lowercase().removeSuffix(".").split('.')
    val tail = parts.last()
    if ((tail.isNotEmpty() && tail.all { it in '0'..'9' }) ||
        (tail.startsWith("0x") && tail.drop(2).all { it in HEX })
    ) return ipv4(parts)
    return host.lowercase()
}

private fun ipv4(parts: List<String>): String? {
    if (parts.size > 4) return null
    val numbers = parts.map { part ->
        val number = when {
            part.startsWith("0x") -> {
                val digits = part.drop(2)
                if (digits.any { it !in HEX }) return null
                digits.ifEmpty { "0" }.toLongOrNull(16)
            }
            part.length > 1 && part.startsWith('0') -> {
                if (part.any { it !in '0'..'7' }) return null
                part.toLongOrNull(8)
            }
            part.isNotEmpty() && part.all { it in '0'..'9' } -> part.toLongOrNull()
            else -> null
        }
        number ?: return null
    }
    if (numbers.dropLast(1).any { it > 255 } || numbers.last() >= (1L shl (8 * (5 - parts.size)))) return null
    val address = numbers.dropLast(1).foldIndexed(numbers.last()) { index, value, number ->
        value + (number shl (24 - 8 * index))
    }
    return listOf(24, 16, 8, 0).joinToString(".") { ((address shr it) and 255).toString() }
}

private const val HEX = "0123456789abcdefABCDEF"
