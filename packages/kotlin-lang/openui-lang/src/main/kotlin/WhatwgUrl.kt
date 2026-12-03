package com.openui.lang

/**
 * The WHATWG URL parser, as far as deciding whether `new URL(value)` throws (native; used by the
 * `url` rule of utils/validation.ts). Technique kept from parser v3.
 */
internal object WhatwgUrl {
    private val SPECIAL = mapOf("http" to 80, "https" to 443, "ws" to 80, "wss" to 443, "ftp" to 21, "file" to -1)

    fun valid(input0: String): Boolean {
        var a = 0
        var b = input0.length
        while (a < b && input0[a] <= ' ') a++
        while (b > a && input0[b - 1] <= ' ') b--
        val sb = StringBuilder()
        for (i in a until b) {
            val c = input0[i]
            if (c != '\t' && c != '\n' && c != '\r') sb.append(c)
        }
        val s = sb.toString()
        if (s.isEmpty() || !isAsciiAlpha(s[0])) return false
        var i = 1
        while (i < s.length && (isAsciiAlpha(s[i]) || s[i] in '0'..'9' || s[i] == '+' || s[i] == '-' || s[i] == '.')) i++
        if (i >= s.length || s[i] != ':') return false
        val scheme = s.substring(0, i).lowercase(java.util.Locale.ROOT)
        val rest = s.substring(i + 1)
        if (SPECIAL.containsKey(scheme)) {
            if (scheme == "file") return true
            var j = 0
            while (j < rest.length && (rest[j] == '/' || rest[j] == '\\')) j++
            var end = j
            while (end < rest.length && rest[end] != '/' && rest[end] != '\\' && rest[end] != '?' && rest[end] != '#') end++
            return authority(rest.substring(j, end), true)
        }
        if (rest.startsWith("//")) {
            var end = 2
            while (end < rest.length && rest[end] != '/' && rest[end] != '?' && rest[end] != '#') end++
            return authority(rest.substring(2, end), false)
        }
        return true
    }

    private fun isAsciiAlpha(c: Char) = (c in 'a'..'z') || (c in 'A'..'Z')

    private fun authority(auth: String, special: Boolean): Boolean {
        val at = auth.lastIndexOf('@')
        val hostPort = if (at >= 0) auth.substring(at + 1) else auth
        if (at >= 0 && hostPort.isEmpty()) return false
        var host: String
        var port: String? = null
        if (hostPort.startsWith("[")) {
            val close = hostPort.indexOf(']')
            if (close < 0) return false
            host = hostPort.substring(0, close + 1)
            val after = hostPort.substring(close + 1)
            if (after.isNotEmpty()) {
                if (after[0] != ':') return false
                port = after.substring(1)
            }
        } else {
            val colon = hostPort.indexOf(':')
            if (colon >= 0) {
                host = hostPort.substring(0, colon)
                port = hostPort.substring(colon + 1)
            } else host = hostPort
        }
        if (port != null) {
            for (c in port) if (c !in '0'..'9') return false
            if (port.isNotEmpty() && port.trimStart('0').length > 5) return false
            if (port.isNotEmpty() && port.toLong() > 65535) return false
        }
        if (host.isEmpty()) return !special && port == null
        if (host.startsWith("[")) return ipv6(host.substring(1, host.length - 1))
        if (!special) {
            for (c in host) if (c.code < 0x20 || c == ' ' || "#/:<>?@[\\]^|".indexOf(c) >= 0 || c.code == 0x7F) return false
            return true
        }
        val decoded = percentDecode(host) ?: return false
        val ascii = try {
            java.net.IDN.toASCII(decoded, java.net.IDN.ALLOW_UNASSIGNED)
        } catch (e: Exception) {
            return false
        }
        if (ascii.isEmpty()) return false
        for (c in ascii) {
            if (c.code <= 0x20 || c.code == 0x7F || "#%/:<>?@[\\]^|".indexOf(c) >= 0) return false
        }
        val lower = ascii.lowercase(java.util.Locale.ROOT)
        val labels = lower.split('.')
        val last = if (labels.size > 1 && labels[labels.size - 1].isEmpty()) labels[labels.size - 2] else labels[labels.size - 1]
        if (last.isNotEmpty() && (last.all { it in '0'..'9' } || (last.startsWith("0x") && last.substring(2).all { JsCoercion.hexDigit(it) >= 0 }))) return ipv4(lower)
        return true
    }

    private fun percentDecode(s: String): String? {
        if (!s.contains('%')) return s
        val bytes = java.io.ByteArrayOutputStream()
        var i = 0
        val raw = s.toByteArray(Charsets.UTF_8)
        while (i < raw.size) {
            val b = raw[i]
            if (b == '%'.code.toByte() && i + 2 < raw.size &&
                byteHex(raw[i + 1]) >= 0 && byteHex(raw[i + 2]) >= 0) {
                bytes.write(byteHex(raw[i + 1]) * 16 + byteHex(raw[i + 2]))
                i += 3
            } else {
                bytes.write(b.toInt())
                i++
            }
        }
        return String(bytes.toByteArray(), Charsets.UTF_8)
    }

    private fun ipv4Number(part: String): Long? {
        if (part.isEmpty()) return null
        var radix = 10
        var p = part
        if (p.length >= 2 && (p.startsWith("0x") || p.startsWith("0X"))) { radix = 16; p = p.substring(2) }
        else if (p.length >= 2 && p.startsWith("0")) { radix = 8; p = p.substring(1) }
        if (p.isEmpty()) return 0
        return try { java.math.BigInteger(p, radix).let { if (it.bitLength() > 40) Long.MAX_VALUE else it.toLong() } } catch (e: NumberFormatException) { null }
    }

    private fun ipv4(host: String): Boolean {
        val parts = host.split('.').toMutableList()
        if (parts.size > 1 && parts[parts.size - 1].isEmpty()) parts.removeAt(parts.size - 1)
        if (parts.size > 4) return false
        val nums = ArrayList<Long>()
        for (p in parts) nums.add(ipv4Number(p) ?: return false)
        for (k in 0 until nums.size - 1) if (nums[k] > 255) return false
        val limit = Math.pow(256.0, (5 - nums.size).toDouble())
        return nums[nums.size - 1].toDouble() < limit
    }

    /** A byte's ASCII hex value, or -1. */
    private fun byteHex(b: Byte): Int = if (b < 0) -1 else JsCoercion.hexDigit(b.toInt().toChar())

    private fun ipv6(s: String): Boolean {
        if (s.isEmpty()) return false
        var groups = 0
        var compressed = false
        var i = 0
        if (s.startsWith("::")) { compressed = true; i = 2; if (i == s.length) return true }
        else if (s.startsWith(":")) return false
        while (i < s.length) {
            var len = 0
            val start = i
            while (i < s.length && JsCoercion.hexDigit(s[i]) >= 0 && len < 5) { i++; len++ }
            if (len > 4) return false
            if (i < s.length && s[i] == '.') {
                if (groups > 6) return false
                val v4 = s.substring(start).split('.')
                if (v4.size != 4) return false
                for (p in v4) {
                    if (p.isEmpty() || p.length > 3 || p.any { it !in '0'..'9' } || (p.length > 1 && p[0] == '0') || p.toInt() > 255) return false
                }
                groups += 2
                i = s.length
                break
            }
            if (len == 0) return false
            groups++
            if (i >= s.length) break
            if (s[i] != ':') return false
            i++
            if (i < s.length && s[i] == ':') {
                if (compressed) return false
                compressed = true
                i++
                if (i >= s.length) break
            } else if (i >= s.length) return false
        }
        return if (compressed) groups < 8 else groups == 8
    }
}
