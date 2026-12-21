// Quote: upstream's lib/Quote over components/Quote: the text at 16/1.6 and an optional muted 13sp
// cite, on the surface with a 3dp ink rule at the start and rounded end corners.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** A quotation or a callout with a side rule; cite names the source. */
@OpenUIName("Quote")
@OpenUIComponent
@Composable
public fun OIUQuote(text: String, modifier: Modifier = Modifier, cite: String? = null) {
    val theme = IntelligentUITheme.current
    val rule = theme.colors.ink
    val body = theme.typography.body.copy(color = theme.colors.ink)
    Column(
        modifier
            .fillMaxWidth()
            .background(theme.colors.surface, RoundedCornerShape(topEnd = 12.dp, bottomEnd = 12.dp))
            .drawBehind {
                val w = 3.dp.toPx()
                val x = if (layoutDirection == LayoutDirection.Rtl) size.width - w else 0f
                drawRect(rule, Offset(x, 0f), Size(w, size.height))
            }
            .padding(start = 19.dp, top = 14.dp, end = 16.dp, bottom = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        OIUInlineText(text, body.lineHeightFactor(1.6f))
        // Upstream draws a cite whenever it is given; an empty one is an empty line, left out here.
        if (!cite.isNullOrEmpty()) OIUInlineText(cite, body.copy(color = theme.colors.muted, fontSize = 13.sp).lineHeightFactor(1.6f))
    }
}
