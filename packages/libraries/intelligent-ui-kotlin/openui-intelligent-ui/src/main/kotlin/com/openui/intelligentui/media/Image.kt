package com.openui.intelligentui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.LocalOpenUIIsStreaming

public enum class OIUImageFit { cover, contain }

internal fun imageRatio(value: Double?): Float =
    value?.takeIf { it > 0.2 && it < 5.0 }?.toFloat() ?: 1.5f

/** Photo from a URL the user or a tool gave; never invent a URL. If it fails to load, an empty photo placeholder shows. aspectRatio is 0.2 to 5 (default 1.5). */
@OpenUIName("Image")
@OpenUIComponent
@Composable
public fun OIUImage(
    src: String,
    alt: String,
    modifier: Modifier = Modifier,
    aspectRatio: Double? = null,
    radius: OIURadius? = null,
    fit: OIUImageFit? = null,
) {
    val theme = IntelligentUITheme.current
    val shape = theme.shape(radius ?: OIURadius.Word(OIURadiusWord.lg)) ?: RectangleShape
    val label = JsWhitespace.trim(alt)
    val source = if (LocalOpenUIIsStreaming.current) null else imageSource(src)
    val loader = LocalIntelligentUIImageLoader.current
    val cache = LocalOIUImageCache.current
    PhotoMemoryEffect()
    val bitmap = source?.let { rememberPhoto(it, loader, cache) }

    BoxWithConstraints(modifier) {
        Box(
            Modifier.width(if (constraints.hasBoundedWidth) maxWidth else 240.dp)
                .aspectRatio(if (LocalOIURowPhoto.current) 4f / 3f else imageRatio(aspectRatio))
                .clip(shape)
                .background(theme.colors.photoEmpty)
                .semantics {
                    role = Role.Image
                    if (label.isNotEmpty()) contentDescription = label
                },
            contentAlignment = Alignment.Center,
        ) {
            if (bitmap == null) {
                LucideIcon("image", 26.dp, theme.colors.photoEmptyIcon, strokeWidth = 1.5f)
            } else {
                Image(
                    bitmap, null, Modifier.matchParentSize(),
                    contentScale = if (fit == OIUImageFit.contain) ContentScale.Fit else ContentScale.Crop,
                )
            }
        }
    }
}
