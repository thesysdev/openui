package com.openui.compose.runtime

/**
 * An http or https URL (the scheme compared ignoring case): the only links `@OpenUrl` hands to the
 * app. `javascript:`, `data:`, `mailto:`, a relative link, a %-encoded scheme or one with leading
 * spaces or control characters is not.
 */
internal fun isWebUrl(url: String): Boolean = webUrl(url) != null

private val SCHEME = Regex("^([A-Za-z][A-Za-z0-9+.-]*):")
private const val HEX = "0123456789ABCDEF"
private const val SUB_DELIMS = "!$&'()*+,;="

/**
 * [url] as the iOS renderer reads it (Foundation `URL(string:)`), when it is http or https. A
 * character a URL cannot hold in the user info, path, query or fragment is percent-encoded as
 * UTF-8 (a space, a double quote, angle brackets, backslash, caret, backtick, braces, bar, square
 * brackets, a control or non-ASCII character, a `%` without two hex digits, a second `#`), so
 * `https://example.com/a b` gives `https://example.com/a%20b`; an existing escape is kept. A
 * non-ASCII host is written in punycode (`xn--`). Null for any other scheme, and for a host or
 * port that holds such a character.
 */
internal fun webUrl(url: String): String? {
    val scheme = SCHEME.find(url)?.groupValues?.get(1) ?: return null
    if (!scheme.equals("http", ignoreCase = true) && !scheme.equals("https", ignoreCase = true)) return null
    val out = StringBuilder(url.length + 8).append(scheme).append(':')
    var rest = url.substring(scheme.length + 1)
    if (rest.startsWith("//")) {
        val end = rest.indexOfAny(charArrayOf('/', '?', '#'), 2).let { if (it < 0) rest.length else it }
        val authority = rest.substring(2, end)
        val at = authority.lastIndexOf('@')
        val hostPort = authority.substring(at + 1)
        if (hostPort.any { it <= ' ' || it.code == 0x7f || it in "\"<>\\^`{|}" } || !validEscapes(hostPort)) return null
        out.append("//")
        if (at >= 0) encode(authority.substring(0, at), ":", out).append('@')
        out.append(asciiHost(hostPort) ?: return null)
        rest = rest.substring(end)
    }
    val hash = rest.indexOf('#')
    val beforeHash = if (hash < 0) rest else rest.substring(0, hash)
    val q = beforeHash.indexOf('?')
    encode(if (q < 0) beforeHash else beforeHash.substring(0, q), ":@/", out)
    if (q >= 0) encode(beforeHash.substring(q + 1), ":@/?", out.append('?'))
    if (hash >= 0) encode(rest.substring(hash + 1), ":@/?", out.append('#'))
    return out.toString()
}

/** [hostPort] with a non-ASCII host in punycode (java.net.IDN); null when it cannot be. */
private fun asciiHost(hostPort: String): String? {
    if (hostPort.all { it.code < 0x80 }) return hostPort
    if (hostPort.startsWith("[")) return null
    val colon = hostPort.lastIndexOf(':')
    val host = if (colon < 0) hostPort else hostPort.substring(0, colon)
    if (colon >= 0 && hostPort.substring(colon + 1).any { it.code >= 0x80 }) return null
    val ascii = try { java.net.IDN.toASCII(host) } catch (e: IllegalArgumentException) { return null }
    return ascii + (if (colon < 0) "" else hostPort.substring(colon))
}

private fun isHex(c: Char) = c in '0'..'9' || c in 'a'..'f' || c in 'A'..'F'

private fun validEscapes(s: String): Boolean {
    for (i in s.indices) if (s[i] == '%' && !(i + 2 < s.length && isHex(s[i + 1]) && isHex(s[i + 2]))) return false
    return true
}

/** Appends [s] with every character outside unreserved, sub-delims, [extra] and valid `%XX` escapes percent-encoded (UTF-8). */
private fun encode(s: String, extra: String, out: StringBuilder): StringBuilder {
    var i = 0
    while (i < s.length) {
        val c = s[i]
        val keep = c.code < 0x80 && (c.isLetterOrDigit() || c in "-._~" || c in SUB_DELIMS || c in extra ||
            (c == '%' && i + 2 < s.length && isHex(s[i + 1]) && isHex(s[i + 2])))
        if (keep) {
            out.append(c)
            i++
            continue
        }
        val n = if (Character.isHighSurrogate(c) && i + 1 < s.length && Character.isLowSurrogate(s[i + 1])) 2 else 1
        for (b in s.substring(i, i + n).toByteArray(Charsets.UTF_8)) {
            val v = b.toInt() and 0xff
            out.append('%').append(HEX[v shr 4]).append(HEX[v and 0xf])
        }
        i += n
    }
    return out
}
