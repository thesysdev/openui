package com.openui.intelligentui.text.markdown

import androidx.compose.runtime.Immutable
import com.openui.intelligentui.webUrl

/** A literal text run with inherited inline formatting and an optional validated web destination. */
@Immutable
internal data class InlineSpan(
    val text: String,
    val styles: Set<InlineStyle> = emptySet(),
    val link: InlineLink? = null,
) {
    val url: String? get() = link?.url
}

/** A single label and destination, shared by all the formatting runs inside that label. */
internal data class InlineLink(val url: String)

internal enum class InlineStyle { Bold, Italic, Strike, Code }

internal sealed interface InlineEvent {
    data class Text(val text: String) : InlineEvent
    data class Open(val style: InlineStyle?, val target: String? = null) : InlineEvent
    data object Close : InlineEvent
}

private data class Token(
    val bodyStart: Int,
    val bodyEnd: Int,
    val end: Int,
    val style: InlineStyle? = null,
    val targetStart: Int? = null,
)

private fun tokens(text: String): Array<Token?> {
    // A backward pass records lookahead once per UTF-16 position, including unmatched brackets.
    val result = arrayOfNulls<Token>(text.length)
    val delimiters = "*_~`"
    val next = IntArray(delimiters.length) { text.length }
    val second = next.copyOf()
    var urlStop = text.length
    var link: Token? = null
    for (index in text.indices.reversed()) {
        val char = text[index]
        val after = index + 1
        if (char == '\n') {
            next.fill(text.length)
            second.fill(text.length)
            link = null
        }
        if (char == ')' || char.isJsSpace()) urlStop = index
        if (char == ']') {
            val target = after + 1
            link = if (text.getOrNull(after) == '(' && target < urlStop && text.getOrNull(urlStop) == ')') {
                Token(0, index, urlStop + 1, targetStart = target)
            } else null
        } else if (char == '[' && link != null && after < link.bodyEnd) {
            result[index] = link.copy(bodyStart = after)
        }
        val delimiter = delimiters.indexOf(char)
        if (delimiter < 0) continue
        val close = next[delimiter]
        if (char != '`' && close == after) {
            val bodyStart = after + 1
            val bodyEnd = second[delimiter]
            if (bodyEnd > bodyStart && bodyEnd < text.lastIndex && text.getOrNull(bodyEnd + 1) == char) {
                val style = if (char == '~') InlineStyle.Strike else InlineStyle.Bold
                result[index] = Token(bodyStart, bodyEnd, bodyEnd + 2, style)
            }
        } else if (after < close && close < text.length &&
            (char == '`' || (char != '~' && !text[after].isJsSpace()))
        ) {
            result[index] = Token(after, close, close + 1, if (char == '`') InlineStyle.Code else InlineStyle.Italic)
        }
        second[delimiter] = close
        next[delimiter] = index
    }
    return result
}

private data class Frame(
    var position: Int,
    val end: Int,
    val styles: Set<InlineStyle> = emptySet(),
    val link: InlineLink? = null,
    val closeEvent: Boolean = false,
)

/**
 * Parses the inline grammar used by Markdown and the text slots. Supports bold, italic,
 * strike, literal backtick code and formatted link labels. Rejected URLs leave their labels
 * visible. Unmatched delimiters and HTML remain literal. Whitespace is preserved here.
 */
internal fun parseInline(text: String): List<InlineSpan> = parseInline(text, null)

internal fun parseInline(text: String, observe: ((InlineEvent) -> Unit)?): List<InlineSpan> {
    if (text.isEmpty()) return emptyList()
    val matches = tokens(text)
    val frames = ArrayDeque<Frame>()
    frames.addLast(Frame(0, text.length))
    val spans = mutableListOf<InlineSpan>()

    fun append(start: Int, end: Int, styles: Set<InlineStyle>, link: InlineLink?) {
        if (start == end) return
        val part = text.substring(start, end)
        observe?.invoke(InlineEvent.Text(part))
        spans += InlineSpan(part, styles, link)
    }

    while (frames.isNotEmpty()) {
        val frame = frames.last()
        val start = frame.position
        if (start == frame.end) {
            frames.removeLast()
            if (frame.closeEvent) observe?.invoke(InlineEvent.Close)
            continue
        }
        var index = start
        while (index < frame.end && (matches[index]?.end ?: Int.MAX_VALUE) > frame.end) index++
        append(start, index, frame.styles, frame.link)
        val token = matches.getOrNull(index)
        if (index == frame.end || token == null) {
            frame.position = frame.end
            continue
        }
        frame.position = token.end
        val target = token.targetStart?.let { text.substring(it, token.end - 1) }
        val url = target?.let(::webUrl)
        val styled = token.style != null || url != null
        if (styled) observe?.invoke(InlineEvent.Open(token.style, target))
        val styles = token.style?.let { frame.styles + it } ?: frame.styles
        val destination = url?.let(::InlineLink) ?: frame.link
        if (token.style == InlineStyle.Code) {
            append(token.bodyStart, token.bodyEnd, styles, destination)
            observe?.invoke(InlineEvent.Close)
        } else {
            frames.addLast(Frame(token.bodyStart, token.bodyEnd, styles, destination, styled))
        }
    }
    return spans
}
