// Code: upstream's lib/Code over components/Code: a framed block (lg radius, a border, the surface)
// with a header (the language, or "code", and a Copy button that says Copied or Couldn't copy for
// 1.5 s) above the source in the monospaced style, scrolled sideways when wider than the block. No
// syntax highlighting, as upstream.
package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import kotlinx.coroutines.delay

/** Code block with a copy button. */
@OpenUIName("Code")
@OpenUIComponent
@Composable
public fun OIUCode(code: String, modifier: Modifier = Modifier, language: String? = null) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.lg)
    Column(
        modifier
            .fillMaxWidth()
            .clip(shape)
            .background(theme.colors.surface)
            .border(1.dp, theme.colors.border, shape),
    ) {
        CodeHeader(code, language)
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(theme.colors.border))
        OIUSourceView(code, theme.typography.code.copy(color = theme.colors.ink), horizontal = 16.dp, vertical = 14.dp)
    }
}

/** What the Copy button shows: its icon, its text and its accessibility label (upstream's STATES). */
internal enum class CopyFeedback(val icon: String, val text: String, val label: String) {
    Idle("copy", "Copy", "Copy code"),
    Copied("check", "Copied", "Copied"),
    Failed("x", "Couldn't copy", "Couldn't copy code"),
}

/** How long Copied or Couldn't copy shows before the button says Copy again. */
internal const val COPY_FEEDBACK_MILLIS: Long = 1500

@Composable
private fun CodeHeader(code: String, language: String?) {
    val theme = IntelligentUITheme.current
    // Deprecated in favour of LocalClipboard; setText is all a copy button needs, and a test can stand in for it.
    @Suppress("DEPRECATION")
    val clipboard = LocalClipboardManager.current
    var feedback by remember { mutableStateOf(CopyFeedback.Idle) }
    var presses by remember { mutableIntStateOf(0) }
    // Each press restarts the 1.5 s; leaving the composition cancels it (upstream's clearTimeout on unmount).
    LaunchedEffect(presses) {
        if (feedback != CopyFeedback.Idle) {
            delay(COPY_FEEDBACK_MILLIS)
            feedback = CopyFeedback.Idle
        }
    }
    val interaction = remember { MutableInteractionSource() }
    val press = interaction.oiuPressState()
    val tint = if (press.hovered) theme.colors.ink else theme.colors.muted
    val small = theme.typography.textXs.copy(color = theme.colors.muted, lineHeight = 18.sp)
    val buttonShape = RoundedCornerShape(6.dp)
    HeaderRow(Modifier.padding(start = 14.dp, end = 8.dp, top = 6.dp, bottom = 6.dp)) {
        BasicText(language?.takeIf { it.isNotEmpty() }?.let(::languageLabel) ?: "code", style = small, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Row(
            Modifier
                .background(if (press.hovered) theme.colors.hover else theme.colors.hover.copy(alpha = 0f), buttonShape)
                .oiuPressable(
                    onClick = {
                        // Upstream's catch: a platform without a usable clipboard says it couldn't copy.
                        feedback = if (runCatching { clipboard.setText(AnnotatedString(code)) }.isSuccess) CopyFeedback.Copied else CopyFeedback.Failed
                        presses++
                    },
                    shape = buttonShape,
                    interactionSource = interaction,
                )
                .semantics { contentDescription = feedback.label }
                .padding(horizontal = 8.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            LucideIcon(feedback.icon, 14.dp, tint)
            BasicText(feedback.text, style = small.copy(color = tint), maxLines = 1)
        }
    }
}

/**
 * The header's two ends (`justify-content: space-between`): the button at its own width at the end,
 * the language in what is left, cut short when long.
 */
@Composable
private fun HeaderRow(modifier: Modifier, content: @Composable () -> Unit) {
    Layout(content, modifier.fillMaxWidth()) { measurables, constraints ->
        val loose = constraints.copy(minWidth = 0, minHeight = 0)
        val button = measurables[1].measure(loose)
        val label = measurables[0].measure(loose.copy(maxWidth = (loose.maxWidth - button.width).coerceAtLeast(0)))
        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else label.width + button.width
        val height = maxOf(label.height, button.height)
        layout(width, height) {
            label.placeRelative(0, (height - label.height) / 2)
            button.placeRelative(width - button.width, (height - button.height) / 2)
        }
    }
}

/** The language with CSS-collapsible whitespace collapsed (the header is one line), at most 4096 characters. */
internal fun languageLabel(language: String): String =
    language.split(' ', '\t', '\n', '\r', '\u000C').filter { it.isNotEmpty() }.joinToString(" ").take(4096)

/**
 * The rows of preformatted [source] as a browser's `<pre>` shows them: carriage returns draw nothing,
 * tabs go to the next eight-column stop, and a final newline adds no empty row.
 */
internal fun preformatted(source: String): String {
    val out = StringBuilder(source.length)
    var column = 0
    for (c in source) {
        when (c) {
            '\r' -> Unit
            '\n' -> { out.append('\n'); column = 0 }
            '\t' -> { val n = 8 - column % 8; repeat(n) { out.append(' ') }; column += n }
            else -> { out.append(c); column++ }
        }
    }
    if (out.endsWith("\n")) out.setLength(out.length - 1)
    return out.toString()
}

/**
 * Preformatted [source] in [style], unwrapped and scrolled sideways when wider than the block, with
 * [horizontal] and [vertical] padding: Code's body, and a Math block ([centered] when it fits).
 */
@Composable
internal fun OIUSourceView(source: String, style: TextStyle, horizontal: Dp, vertical: Dp, modifier: Modifier = Modifier, centered: Boolean = false) {
    val text = remember(source) { preformatted(source) }
    // The scroll keeps the full width as its minimum, so a narrower source can sit centred in it.
    Box(
        modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        contentAlignment = if (centered) Alignment.TopCenter else Alignment.TopStart,
    ) {
        BasicText(text, Modifier.padding(horizontal = horizontal, vertical = vertical), style = style, softWrap = false)
    }
}
