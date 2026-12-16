// Image decoding and the photo cache's memory callbacks, on the Android platform classes.
package com.openui.intelligentui

import android.content.ComponentCallbacks2
import android.content.res.Configuration
import android.graphics.BitmapFactory
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Decodes an image file's bytes into at most [maxPixels] pixels, scaling a larger image down.
 * Null when the bytes are no image, or declare more than [MAX_SOURCE_PIXELS].
 */
internal fun decodeImageBitmap(bytes: ByteArray, maxPixels: Long): ImageBitmap? {
    // Read the size first, so a large photo is never allocated at its full size.
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    val width = bounds.outWidth
    val height = bounds.outHeight
    if (width <= 0 || height <= 0 || width.toLong() * height > MAX_SOURCE_PIXELS) return null
    // The decoder halves a photo cheaply as it reads it: halve until it fits.
    var sample = 1
    while ((width / sample).toLong() * (height / sample) > maxPixels) sample *= 2
    val options = BitmapFactory.Options().apply { inSampleSize = sample }
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.asImageBitmap()
}

/**
 * The pixels the app-wide photo cache may hold: an eighth of the app's heap limit as bitmaps
 * (4 bytes a pixel), between one photo and 8 MP (32 MB).
 */
internal fun photoCachePixels(): Long =
    (Runtime.getRuntime().maxMemory() / 8 / 4).coerceIn(PHOTO_PIXELS, 4 * PHOTO_PIXELS)

private val trimRegistered = AtomicBoolean(false)

/** Registers, once for the app, to empty the photo cache when the system asks for memory back. */
@Composable
internal fun PhotoMemoryEffect() {
    val app = LocalContext.current.applicationContext
    LaunchedEffect(app) {
        if (trimRegistered.compareAndSet(false, true)) {
            app.registerComponentCallbacks(object : ComponentCallbacks2 {
                override fun onTrimMemory(level: Int) {
                    // The app left the screen, or the system is short of memory while it runs.
                    if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) clearSharedPhotos()
                }
                override fun onConfigurationChanged(newConfig: Configuration) = Unit
                @Deprecated("Deprecated in Java")
                override fun onLowMemory() = clearSharedPhotos()
            })
        }
    }
}
