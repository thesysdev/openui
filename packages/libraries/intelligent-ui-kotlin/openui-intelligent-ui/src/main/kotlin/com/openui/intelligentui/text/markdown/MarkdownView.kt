package com.openui.intelligentui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.intelligentui.text.markdown.MarkdownBlock
import com.openui.intelligentui.text.markdown.MarkdownText
import com.openui.intelligentui.text.markdown.parseMarkdown

/** Prose with headings, lists, quotes, code and tables. */
@OpenUIName("Markdown")
@OpenUIComponent
@Composable
public fun OIUMarkdown(text: String, modifier: Modifier = Modifier) {
    val blocks = remember(text) { parseMarkdown(text) }
    val body = IntelligentUITheme.textStyle.copy(lineHeight = 26.4.sp)
    Column(modifier.fillMaxWidth().clipToBounds()) {
        for (block in blocks) {
            if (block.gapBeforeDp > 0) Spacer(Modifier.height(block.gapBeforeDp.dp))
            MarkdownBlockView(block, body)
        }
    }
}

@Composable
private fun MarkdownBlockView(block: MarkdownBlock, body: TextStyle) {
    val theme = IntelligentUITheme.current
    when (block) {
        is MarkdownBlock.Heading -> {
            val style = when (block.level) {
                1 -> body.copy(fontSize = 22.sp, lineHeight = 28.6.sp, letterSpacing = (-0.5).sp)
                2 -> body.copy(fontSize = 19.sp, lineHeight = 25.65.sp, letterSpacing = (-0.3).sp)
                else -> body.copy(fontSize = 16.sp, lineHeight = 22.4.sp)
            }
            MarkdownWords(
                block.content,
                style.copy(color = theme.colors.ink, fontWeight = theme.typography.semibold),
                Modifier.semantics { heading() },
            )
        }
        is MarkdownBlock.Paragraph -> MarkdownWords(block.content, body)
        is MarkdownBlock.Quote -> MarkdownWords(
            block.content,
            body.copy(color = theme.colors.ink),
            Modifier.fillMaxWidth()
                .background(theme.colors.surface, RoundedCornerShape(topEnd = 12.dp, bottomEnd = 12.dp))
                .drawBehind {
                    val width = 3.dp.toPx()
                    val start = if (layoutDirection == LayoutDirection.Ltr) 0f else size.width - width
                    drawRect(theme.colors.borderStrong, Offset(start, 0f), Size(width, size.height))
                }
                .padding(start = 3.dp + theme.spacing.groupLg, end = theme.spacing.groupLg)
                .padding(vertical = theme.spacing.group),
        )
        is MarkdownBlock.Listing -> Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val marker = body.copy(
                color = theme.colors.muted,
                fontWeight = if (block.start != null) theme.typography.medium else body.fontWeight,
                fontFeatureSettings = if (block.start != null) "tnum" else body.fontFeatureSettings,
            )
            for (item in block.items) {
                Row(Modifier.padding(start = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    BasicText(item.marker, Modifier.alignByBaseline(), style = marker)
                    MarkdownWords(item.content, body, Modifier.alignByBaseline())
                }
            }
        }
        is MarkdownBlock.Code -> MarkdownCode(block.text, theme.typography.code.copy(color = body.color))
        is MarkdownBlock.Rule -> {
            Spacer(Modifier.fillMaxWidth().height(1.dp).background(theme.colors.border))
            Spacer(Modifier.height(block.gapAfterDp.dp))
        }
        is MarkdownBlock.Table -> MarkdownTable(block)
    }
}

@Composable
private fun MarkdownWords(content: MarkdownText, style: TextStyle, modifier: Modifier = Modifier) {
    BasicText(rememberInlineMarkdown(content.spans, style), modifier, style)
}

@Composable
private fun MarkdownCode(text: String, style: TextStyle) {
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.md)
    BoxWithConstraints(Modifier.fillMaxWidth().clip(shape).background(theme.colors.surface)) {
        val scroll = if (constraints.hasBoundedWidth) Modifier.horizontalScroll(rememberScrollState()) else Modifier
        BasicText(
            text,
            scroll.padding(horizontal = theme.spacing.groupLg, vertical = 14.dp),
            style = style,
            softWrap = false,
        )
    }
}
