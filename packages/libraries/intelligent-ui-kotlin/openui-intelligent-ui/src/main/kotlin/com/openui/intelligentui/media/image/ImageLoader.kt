package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.key
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.ImageBitmap
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.util.Base64

/**
 * Fetches the bytes of an Image's source: an http(s) URL or a `data:` URI. Provide your own with
 * [LocalIntelligentUIImageLoader] to load through your app's HTTP client (its cache, headers and
 * certificates); the library decodes and scales the bytes. Called off the main thread; return null
 * for a source that cannot be loaded.
 */
public fun interface IntelligentUIImageLoader {
    public suspend fun load(source: String): ByteArray?
}

/** The loader Image uses. The default reads with `java.net`: at most 4 MB, in at most 5 s. */
public val LocalIntelligentUIImageLoader: ProvidableCompositionLocal<IntelligentUIImageLoader> = staticCompositionLocalOf {
    IntelligentUIImageLoader(::loadImageBytes)
}

/** The photos already decoded. One cache for the whole app by default, so a photo scrolled away and back is not loaded again. */
internal val LocalOIUImageCache = staticCompositionLocalOf { SharedPhotoCache }

private const val MAX_BYTES = 4 * 1024 * 1024
private const val TIMEOUT_MS = 5_000

/** A photo is decoded to at most this many pixels: a larger one is scaled down as it is decoded. */
internal const val PHOTO_PIXELS = 2_000_000L

/** A source declaring more pixels than this is not decoded at all. */
internal const val MAX_SOURCE_PIXELS = 64_000_000L

private const val CACHE_PHOTOS = 16

/** Decoded photos by source, the least recently used dropped first, within a pixel budget. */
internal class PhotoCache(private val pixelLimit: Long = photoCachePixels(), private val countLimit: Int = CACHE_PHOTOS) {
    private val photos = LinkedHashMap<String, ImageBitmap>(8, 0.75f, true)
    private var pixels = 0L

    internal operator fun get(source: String): ImageBitmap? = synchronized(this) { photos[source] }

    internal fun put(source: String, bitmap: ImageBitmap): Unit = synchronized(this) {
        val area = bitmap.width.toLong() * bitmap.height
        if (area > pixelLimit) return
        photos.put(source, bitmap)?.let { pixels -= it.width.toLong() * it.height }
        pixels += area
        trimTo(pixelLimit)
    }

    /** Drops every photo: one on screen stays with its view and is decoded again when next asked for. */
    internal fun clear(): Unit = synchronized(this) { trimTo(0) }

    private fun trimTo(limit: Long) {
        val entries = photos.entries.iterator()
        while (entries.hasNext() && (photos.size > countLimit || pixels > limit)) {
            val old = entries.next().value
            pixels -= old.width.toLong() * old.height
            entries.remove()
        }
    }
}

private val SharedPhotoCache = PhotoCache()

/** Empties the app-wide photo cache: what the platform half calls when the system runs low on memory. */
internal fun clearSharedPhotos(): Unit = SharedPhotoCache.clear()

@Composable
internal fun rememberPhoto(source: String, loader: IntelligentUIImageLoader, cache: PhotoCache): ImageBitmap? {
    return key(source, loader, cache) {
        val photo by produceState(cache[source], source) {
            if (value == null) {
                val bitmap = try {
                    withContext(Dispatchers.IO) { loader.load(source)?.let(::decodePhoto) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    null
                }
                if (bitmap != null) cache.put(source, bitmap)
                value = bitmap
            }
        }
        photo
    }
}

internal fun imageSource(value: String): String? {
    val source = JsWhitespace.trim(value)
    if (source.startsWith("data:", ignoreCase = true)) return source
    val uri = try {
        URI(source.replace(" ", "%20"))
    } catch (_: java.net.URISyntaxException) {
        return null
    }
    return uri.toASCIIString().takeIf {
        uri.scheme?.lowercase() in setOf("http", "https") && uri.host != null
    }
}

internal fun decodePhoto(bytes: ByteArray): ImageBitmap? {
    if (bytes.isEmpty() || bytes.size > MAX_BYTES) return null
    return try {
        decodeImageBitmap(bytes, PHOTO_PIXELS)
    } catch (_: Exception) {
        null
    }
}

private fun loadImageBytes(source: String): ByteArray? {
    if (source.startsWith("data:", ignoreCase = true)) return decodeImageData(source)
    val connection = URI(source).toURL().openConnection() as HttpURLConnection
    val started = System.nanoTime()
    connection.connectTimeout = TIMEOUT_MS
    connection.readTimeout = TIMEOUT_MS
    connection.instanceFollowRedirects = true
    try {
        if (connection.responseCode !in 200..299 || connection.contentLengthLong > MAX_BYTES) return null
        return connection.inputStream.use { input ->
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                if (output.size() + count > MAX_BYTES || System.nanoTime() - started > TIMEOUT_MS * 1_000_000L) return null
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        }
    } finally {
        connection.disconnect()
    }
}

internal fun decodeImageData(source: String): ByteArray? {
    val comma = source.indexOf(',')
    if (comma < 5 || source.length > 3 * MAX_BYTES) return null
    val output = ByteArrayOutputStream()
    var index = comma + 1
    while (index < source.length && source[index] != '#') {
        val ch = source[index++]
        if (ch == '%') {
            val high = source.getOrNull(index++)?.digitToIntOrNull(16) ?: return null
            val low = source.getOrNull(index++)?.digitToIntOrNull(16) ?: return null
            output.write(high * 16 + low)
        } else if (ch.code < 128) {
            output.write(ch.code)
        } else {
            val codePoint = source.codePointAt(index - 1)
            index += Character.charCount(codePoint) - 1
            output.write(String(Character.toChars(codePoint)).encodeToByteArray())
        }
        if (output.size() > (MAX_BYTES * 4 / 3 + 4)) return null
    }
    val bytes = output.toByteArray()
    val decoded = if (source.substring(5, comma).endsWith(";base64", ignoreCase = true)) {
        try {
            Base64.getDecoder().decode(bytes.filterNot { it.toInt().toChar() in " \t\r\n\u000c" }.toByteArray())
        } catch (_: IllegalArgumentException) {
            return null
        }
    } else bytes
    return decoded.takeIf { it.size <= MAX_BYTES }
}
