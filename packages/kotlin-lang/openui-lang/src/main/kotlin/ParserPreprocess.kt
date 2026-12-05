package com.openui.lang

/**
 * lang-core parser/parser.ts: preprocess, stripFences, stripComments, openerCode, scanCode,
 * startsProgram. The regexes are written out by hand with JS semantics: `\s` is JS whitespace
 * (newlines included), `\w` is ASCII, and `.` does not match `\r`, ` ` or ` `.
 */
internal object ParserPreprocess {
    private fun isWordChar(c: Char) = JsCoercion.isAsciiWord(c)

    /** STATEMENT_START `^\s*\$?[A-Za-z_]\w*\s*=(?!=)` at `from`: the index after `=`, or -1. */
    fun statementStartEnd(input: CharSequence, from: Int): Int {
        var i = from
        val n = input.length
        while (i < n && JsCoercion.isJsWs(input[i])) i++
        if (i < n && input[i] == '$') i++
        if (i >= n) return -1
        val c = input[i]
        if (!((c in 'a'..'z') || (c in 'A'..'Z') || c == '_')) return -1
        i++
        while (i < n && isWordChar(input[i])) i++
        while (i < n && JsCoercion.isJsWs(input[i])) i++
        if (i >= n || input[i] != '=') return -1
        if (i + 1 < n && input[i + 1] == '=') return -1
        return i + 1
    }

    fun isStatementStart(input: CharSequence): Boolean = statementStartEnd(input, 0) >= 0

    class FenceLine(val tag: String, val rest: String)

    private fun isSpaceOrTab(c: Char) = c == ' ' || c == '\t'

    /** FENCE_LINE `^[ \t]*```[ \t]*([\w.+-]*)[ \t]*(.*?)[ \t]*\r?$`: tag and rest, or null. */
    fun fenceLine(line: CharSequence): FenceLine? {
        var i = 0
        val n = line.length
        while (i < n && isSpaceOrTab(line[i])) i++
        if (!(i + 2 < n && line[i] == '`' && line[i + 1] == '`' && line[i + 2] == '`')) return null
        i += 3
        while (i < n && isSpaceOrTab(line[i])) i++
        val tagStart = i
        while (i < n && (isWordChar(line[i]) || line[i] == '.' || line[i] == '+' || line[i] == '-')) i++
        val tag = line.subSequence(tagStart, i).toString()
        while (i < n && isSpaceOrTab(line[i])) i++
        var end = n
        if (end > i && line[end - 1] == '\r') end--
        for (k in i until end) {
            val c = line[k]
            if (c == '\r' || c == ' ' || c == ' ') return null
        }
        while (end > i && isSpaceOrTab(line[end - 1])) end--
        return FenceLine(tag, line.subSequence(i, end).toString())
    }

    /** lang-core parser.ts: openerCode. */
    fun openerCode(tag: String, rest: String): String? {
        if (isStatementStart(rest)) return rest
        if (tag.isNotEmpty() && rest.startsWith("=") && !rest.startsWith("==")) return "$tag $rest"
        return null
    }

    /** lang-core parser.ts: scanCode's state: an open "..." string, and the bracket depth. */
    class ScanState {
        @JvmField var open = false
        @JvmField var depth = 0
    }

    /** lang-core parser.ts: scanCode. */
    fun scanCode(line: CharSequence, state: ScanState) {
        var i = 0
        while (i < line.length) {
            val c = line[i]
            if (state.open) {
                if (c == '\\') i++
                else if (c == '"') state.open = false
            } else if (c == '"') state.open = true
            else if (c == '(' || c == '[' || c == '{') state.depth++
            else if ((c == ')' || c == ']' || c == '}') && state.depth > 0) state.depth--
            i++
        }
    }

    /** lang-core parser.ts: startsProgram (`^(\s*(\/\/|#)[^\n]*\n)+` stripped, then STATEMENT_START). */
    fun startsProgram(block: CharSequence): Boolean {
        val pos = commentsEnd(block)
        return pos >= 0 && statementStartEnd(block, pos) >= 0
    }

    /**
     * Where startsProgram's comment strip ends: the start of the first line that is not a `//` or `#`
     * comment; -1 when the text ends before one does (inside a comment line, in whitespace, or at a lone
     * `/`), where appended text could still change the answer.
     */
    fun commentsEnd(t: CharSequence): Int {
        val n = t.length
        var pos = 0
        while (true) {
            var j = pos
            while (j < n && JsCoercion.isJsWs(t[j])) j++
            if (j >= n) return -1
            if (t[j] == '#' || (t[j] == '/' && j + 1 < n && t[j + 1] == '/')) {
                var nl = j
                while (nl < n && t[nl] != '\n') nl++
                if (nl >= n) return -1
                pos = nl + 1
                continue
            }
            if (t[j] == '/' && j + 1 >= n) return -1
            return pos
        }
    }

    /** lang-core parser.ts: stripFences. */
    fun stripFences(input: String): String {
        if (input.indexOf("```") < 0) return input
        val blocks = ArrayList<String>()
        val outside = ArrayList<String>()
        var body: ArrayList<String>? = null
        var script = false
        val scan = ScanState()
        var lineStart = 0
        while (lineStart <= input.length) {
            var nl = input.indexOf('\n', lineStart)
            if (nl < 0) nl = input.length
            val line = input.substring(lineStart, nl)
            lineStart = nl + 1
            val fence = if (scan.open) null else fenceLine(line)
            if (fence == null) {
                if (script) continue
                (body ?: outside).add(line)
                if (scan.open || scan.depth > 0 || body != null || isStatementStart(line)) scanCode(line, scan)
                continue
            }
            scan.depth = 0
            if (body != null) {
                if (!script) blocks.add(body.joinToString("\n"))
                body = null
                script = false
                continue
            }
            if (fence.rest.contains("```")) continue
            val code = openerCode(fence.tag, fence.rest)
            script = fence.tag.lowercase(java.util.Locale.ROOT) == "openui-js"
            body = ArrayList()
            if (code != null) body.add(code)
        }
        val open = body
        if (open != null && !script) blocks.add(open.joinToString("\n"))
        if (blocks.any { startsProgram(it) }) return blocks.joinToString("\n")
        val unfenced = outside.any { isStatementStart(it) }
        return if (unfenced || blocks.all { JsCoercion.trim(it).isEmpty() }) outside.joinToString("\n") else blocks.joinToString("\n")
    }

    /** stripComments' string state carried across lines. */
    class CommentState {
        @JvmField var inStr: Char = 0.toChar()
        fun copy(): CommentState { val c = CommentState(); c.inStr = inStr; return c }
    }

    /** stripComments for one line `[start, end)` (without its newline), appended to `out`. */
    fun stripLine(line: CharSequence, start: Int, end: Int, state: CommentState, out: StringBuilder) {
        var i = start
        while (i < end) {
            val c = line[i]
            if (state.inStr != 0.toChar()) {
                if (c == '\\' && i + 1 < end) { i += 2; continue }
                if (c == state.inStr) state.inStr = 0.toChar()
                i++
                continue
            }
            if (c == '"' || c == '\'') { state.inStr = c; i++; continue }
            if ((c == '/' && i + 1 < end && line[i + 1] == '/') || c == '#') {
                var e = i
                while (e > start && JsCoercion.isJsWs(line[e - 1])) e--
                out.append(line, start, e)
                return
            }
            i++
        }
        out.append(line, start, end)
    }

    /** lang-core parser.ts: stripComments. */
    fun stripComments(input: String): String {
        val out = StringBuilder(input.length)
        val state = CommentState()
        var start = 0
        while (true) {
            val nl = input.indexOf('\n', start)
            if (nl < 0) { stripLine(input, start, input.length, state, out); break }
            stripLine(input, start, nl, state, out)
            out.append('\n')
            start = nl + 1
        }
        return out.toString()
    }

    /** lang-core parser.ts: preprocess. */
    fun preprocess(input: String): String = JsCoercion.trim(stripComments(stripFences(JsCoercion.trim(input))))
}

/**
 * lang-core parser.ts: `preprocess(buf)` for a stream, maintained incrementally (plan §12.2). The
 * invariant after every [update] is `cleaned == preprocess(raw)`, where cleaned is
 * `text[lead, trimEnd)`.
 *
 * Committed raw lines (ended by `\n`) go once through the stripFences machine (fence, block, script
 * and scan state, and the inputs of its blocks-or-outside decision), and each of its two output
 * streams keeps stripComments' string state, so both candidate outputs are kept as text. The last,
 * partial raw line is placed tentatively: a line that cannot be a fence line is followed character by
 * character across pushes (only its comment cut is tracked; its text is the raw text); a possible fence
 * line is re-read whole (fence lines are short). Leading and trailing whitespace of the input only
 * add whitespace at the ends of the output, which the final trim removes, so they need no state.
 */
internal class IncrementalPreprocess(private val raw: CharSequence) {
    /** The chosen output (before the final trim); positions below a snapshot are never rewritten. */
    val text = ChunkedText()
    /** First non-whitespace index of [text], or [text].length. */
    var lead = 0
        private set
    /** One past the last non-whitespace index of [text] (at least [lead]). */
    var trimEnd = 0
        private set

    private class Stream {
        val text = StringBuilder()
        var items = 0
        val comments = ParserPreprocess.CommentState()
        fun add(line: CharSequence, s: Int, e: Int) {
            if (items > 0) text.append('\n')
            ParserPreprocess.stripLine(line, s, e, comments, text)
            items++
        }
        val sepLen: Int get() = if (items > 0) 1 else 0
    }

    private val outside = Stream()
    private val blocks = Stream()

    // Raw position: start of the partial line; and how far newlines were searched.
    private var started = false
    private var lineStart = 0
    private var nlSearched = 0

    // stripFences state over committed lines.
    private var bodyOpen = false
    private var script = false
    private val scan = ParserPreprocess.ScanState()
    private var openEmpty = false
    private var openNonBlank = false
    private var openRaw: StringBuilder? = null
    private var openRawLines = 0
    private var openDecided = -1
    private var anyClosedStarts = false
    private var anyOutsideStatement = false
    private var allClosedBlank = true

    // The partial line's tracked comment cut (stream and line start it belongs to).
    private var pLine = -1
    private var pStream: Stream? = null
    private val pState = ParserPreprocess.CommentState()
    private var pDone = 0
    private var pCut = -1
    private var pBlankLine = -1
    private var pBlankDone = 0
    private var pNonBlank = false

    // What [text] currently holds: the chosen stream's committed length, and the partial line's part.
    private var cStream: Stream? = null
    private var cCommitted = 0
    private var cPLine = -1
    private var cPVisible = 0

    /** Bring [text] up to date with [raw]; returns the first [text] index that changed (or MAX_VALUE). */
    fun update(): Int {
        if (!started) {
            var i = 0
            while (i < raw.length && JsCoercion.isJsWs(raw[i])) i++
            if (i == raw.length) return Int.MAX_VALUE
            started = true
            lineStart = i
            nlSearched = i
        }
        // Commit complete lines.
        var i = nlSearched
        val n = raw.length
        while (i < n) {
            if (raw[i] == '\n') { feedLine(lineStart, i); lineStart = i + 1 }
            i++
        }
        nlSearched = n
        return place()
    }

    // ─── Committed lines (lang-core stripFences loop body) ───

    private fun feedLine(s: Int, e: Int) {
        val fence = if (scan.open || !isFenceCandidate(raw, s, e)) null else ParserPreprocess.fenceLine(raw.subSequence(s, e))
        if (fence == null) {
            if (script) return
            if (bodyOpen) addBodyLine(s, e)
            else {
                outside.add(raw, s, e)
                if (!anyOutsideStatement && statementStart(raw, s, e)) anyOutsideStatement = true
            }
            if (scan.open || scan.depth > 0 || bodyOpen || statementStart(raw, s, e)) ParserPreprocess.scanCode(raw.subSequence(s, e), scan)
            return
        }
        scan.depth = 0
        if (bodyOpen) { closeBlock(); return }
        if (fence.rest.contains("```")) return
        openBlock(ParserPreprocess.openerCode(fence.tag, fence.rest), fence.tag.lowercase(java.util.Locale.ROOT) == "openui-js")
    }

    private fun addBodyLine(s: Int, e: Int) {
        blocks.add(raw, s, e)
        openEmpty = false
        if (!openNonBlank && hasNonWs(raw, s, e)) openNonBlank = true
        val r = openRaw
        if (r != null && openDecided < 0) {
            if (openRawLines > 0) r.append('\n')
            r.append(raw, s, e)
            openRawLines++
            openDecided = startsProgramStable(r)
        }
    }

    private fun openBlock(code: String?, isScript: Boolean) {
        bodyOpen = true
        script = isScript
        if (isScript) { openEmpty = false; openRaw = null; return }
        openEmpty = code == null
        openNonBlank = code != null && hasNonWs(code, 0, code.length)
        if (code != null) blocks.add(code, 0, code.length)
        openRaw = StringBuilder(code ?: "")
        openRawLines = if (code != null) 1 else 0
        openDecided = startsProgramStable(openRaw!!)
    }

    private fun closeBlock() {
        if (!script) {
            if (openEmpty) blocks.add("", 0, 0)
            if (openStartsWith(null)) anyClosedStarts = true
            if (openNonBlank) allClosedBlank = false
        }
        bodyOpen = false
        script = false
        openEmpty = false
        openRaw = null
        if (pStream === blocks) pLine = -1
    }

    /** startsProgram of the open block, with `extra` (the partial line) appended as its next line. */
    private fun openStartsWith(extra: CharSequence?): Boolean {
        if (openDecided >= 0) return openDecided == 1
        val r = openRaw ?: return false
        return startsProgramNow(r, extra, if (openRawLines > 0) 1 else 0)
    }

    // ─── The partial line and the decision ───

    private fun place(): Int {
        val ps = lineStart
        val pe = raw.length
        var target: Stream? = null
        var newBlockCode: String? = null
        var newBlock = false
        var fenceLine = false
        if (!scan.open && isFenceCandidate(raw, ps, pe)) {
            val fence = ParserPreprocess.fenceLine(raw.subSequence(ps, pe))
            if (fence != null) {
                fenceLine = true
                if (!bodyOpen && !fence.rest.contains("```") && fence.tag.lowercase(java.util.Locale.ROOT) != "openui-js") {
                    newBlock = true
                    newBlockCode = ParserPreprocess.openerCode(fence.tag, fence.rest)
                }
            }
        }
        if (!fenceLine && !script) target = if (bodyOpen) blocks else outside
        // The partial line's comment cut, followed across pushes.
        var visible = 0
        if (target != null) {
            if (pLine != ps || pStream !== target) {
                pLine = ps; pStream = target
                pState.inStr = target.comments.inStr
                pDone = ps; pCut = -1
            }
            advanceCut(pe)
            visible = if (pCut >= 0) trimmedCut(ps, pCut) - ps else pe - ps
        } else pLine = -1

        val pView = if (target != null) RangeView(raw, ps, pe) else null
        val openInBlocks = bodyOpen && !script
        val someStarts = anyClosedStarts ||
            (openInBlocks && openStartsWith(if (target === blocks) pView else null)) ||
            (newBlock && ParserPreprocess.startsProgram(newBlockCode ?: ""))
        val unfenced = anyOutsideStatement || (target === outside && statementStart(raw, ps, pe))
        val everyBlank = allClosedBlank &&
            (!openInBlocks || (!openNonBlank && !(target === blocks && partialNonBlank(ps, pe)))) &&
            (!newBlock || newBlockCode == null || !hasNonWs(newBlockCode, 0, newBlockCode.length))
        val chosen = if (someStarts) blocks else if (unfenced || everyBlank) outside else blocks

        // The chosen output's tentative suffix: the partial line, or an open block's empty item.
        val suffix = StringBuilder()
        var pPart = false
        if (target === chosen) pPart = true
        else if (chosen === blocks) {
            if (openInBlocks && openEmpty) { suffix.append(if (blocks.items > 0) "\n" else "") }
            if (newBlock) {
                if (blocks.items > 0) suffix.append('\n')
                val c = newBlockCode ?: ""
                val st = ParserPreprocess.CommentState(); st.inStr = blocks.comments.inStr
                ParserPreprocess.stripLine(c, 0, c.length, st, suffix)
            }
        }
        return apply(chosen, pPart, ps, visible, suffix)
    }

    /** Whether the partial raw line has a non-whitespace char, followed across pushes. */
    private fun partialNonBlank(ps: Int, pe: Int): Boolean {
        if (pBlankLine != ps) { pBlankLine = ps; pBlankDone = ps; pNonBlank = false }
        while (!pNonBlank && pBlankDone < pe) { if (!JsCoercion.isJsWs(raw[pBlankDone])) pNonBlank = true; pBlankDone++ }
        return pNonBlank
    }

    /** Follow stripLine's comment detection over the partial line up to `pe`, stopping before an undecided char. */
    private fun advanceCut(pe: Int) {
        if (pCut >= 0) return
        var i = pDone
        while (i < pe) {
            val c = raw[i]
            if (pState.inStr != 0.toChar()) {
                if (c == '\\') { if (i + 1 >= pe) break; i += 2; continue }
                if (c == pState.inStr) pState.inStr = 0.toChar()
                i++
                continue
            }
            if (c == '"' || c == '\'') { pState.inStr = c; i++; continue }
            if (c == '#') { pCut = i; break }
            if (c == '/') {
                if (i + 1 >= pe) break
                if (raw[i + 1] == '/') { pCut = i; break }
            }
            i++
        }
        pDone = i
    }

    private fun trimmedCut(ps: Int, cut: Int): Int {
        var e = cut
        while (e > ps && JsCoercion.isJsWs(raw[e - 1])) e--
        return e
    }

    /** Make [text] = chosen.committed + (partial line part | suffix); returns the first changed index. */
    private fun apply(chosen: Stream, pPart: Boolean, ps: Int, visible: Int, suffix: StringBuilder): Int {
        val committed = chosen.text.length
        val sep = if (pPart) chosen.sepLen else 0
        val oldLen = text.length
        var first: Int
        if (chosen === cStream && committed == cCommitted && pPart && cPLine == ps && text.length == committed + sep + cPVisible) {
            // Same partial line, grown or cut: a delta at its end.
            val base = committed + sep
            if (visible >= cPVisible) { text.append(raw, ps + cPVisible, ps + visible); first = oldLen }
            else { text.truncate(base + visible); first = base + visible }
        } else {
            // General: keep the common prefix from where the previous committed part ended.
            val from = if (chosen === cStream) minOf(cCommitted, committed) else 0
            val target = TargetView(chosen.text, committed, if (pPart) (if (sep > 0) "\n" else "") else suffix, raw, pPart, ps, visible)
            var d = from
            val limit = minOf(text.length, target.length)
            while (d < limit && text.charAt(d) == target[d]) d++
            if (d < text.length) text.truncate(d)
            for (k in d until target.length) text.append(target[k])
            first = d
        }
        cStream = chosen
        cCommitted = committed
        cPLine = if (pPart) ps else -1
        cPVisible = if (pPart) visible else 0
        if (first >= oldLen && text.length == oldLen) first = Int.MAX_VALUE
        // Leading and trailing whitespace of the output.
        if (first != Int.MAX_VALUE && !(lead < trimEnd && lead < first)) {
            // Text before min(first, lead) is unchanged whitespace.
            var l = minOf(first, lead)
            while (l < text.length && JsCoercion.isJsWs(text.charAt(l))) l++
            lead = l
        }
        var e = text.length
        while (e > lead && JsCoercion.isJsWs(text.charAt(e - 1))) e--
        trimEnd = e
        return first
    }

    /** chosen.committed[0, committed) + head + (partial line range | nothing). */
    private class TargetView(val committed: CharSequence, val n: Int, val head: CharSequence, val raw: CharSequence, val pPart: Boolean, val ps: Int, val visible: Int) {
        val length: Int = n + head.length + (if (pPart) visible else 0)
        operator fun get(i: Int): Char = when {
            i < n -> committed[i]
            i < n + head.length -> head[i - n]
            else -> raw[ps + (i - n - head.length)]
        }
    }

    /** A read-only view of `s[from, to)`. */
    private class RangeView(private val s: CharSequence, private val from: Int, private val to: Int) : CharSequence {
        override val length: Int get() = to - from
        override fun get(index: Int): Char = s[from + index]
        override fun subSequence(startIndex: Int, endIndex: Int): CharSequence = RangeView(s, from + startIndex, from + endIndex)
        override fun toString(): String = s.subSequence(from, to).toString()
    }

    companion object {
        /** `[ \t]*` then text that is "```" or could still become it. */
        fun isFenceCandidate(s: CharSequence, from: Int, to: Int): Boolean {
            var i = from
            while (i < to && (s[i] == ' ' || s[i] == '\t')) i++
            var k = 0
            while (k < 3 && i + k < to) { if (s[i + k] != '`') return false; k++ }
            return true
        }

        fun hasNonWs(s: CharSequence, from: Int, to: Int): Boolean {
            for (i in from until to) if (!JsCoercion.isJsWs(s[i])) return true
            return false
        }

        fun statementStart(s: CharSequence, from: Int, to: Int): Boolean =
            ParserPreprocess.statementStartEnd(RangeView(s, from, to), 0) >= 0

        /** startsProgram(a + "\n" + p), or of `a + p` when `sep` is 0 (p: a partial line, so it holds no newline). */
        fun startsProgramNow(a: CharSequence, p: CharSequence?, sep: Int): Boolean =
            ParserPreprocess.startsProgram(if (p == null) a else Joined(a, p, sep))

        /** startsProgram's answer if no appended text can change it: 1 or 0; -1 when it may still change. */
        fun startsProgramStable(t: CharSequence): Int {
            val n = t.length
            val pos = ParserPreprocess.commentsEnd(t)
            if (pos < 0) return -1
            var i = pos
            while (i < n && JsCoercion.isJsWs(t[i])) i++
            if (i >= n) return -1
            if (t[i] == '$') { i++; if (i >= n) return -1 }
            val c = t[i]
            if (!((c in 'a'..'z') || (c in 'A'..'Z') || c == '_')) return 0
            i++
            while (i < n && JsCoercion.isAsciiWord(t[i])) i++
            if (i >= n) return -1
            while (i < n && JsCoercion.isJsWs(t[i])) i++
            if (i >= n) return -1
            if (t[i] != '=') return 0
            if (i + 1 >= n) return -1
            return if (t[i + 1] == '=') 0 else 1
        }
    }

    /** `a + "\n" + b` (or `a + b` when `sep` is 0) without copying. */
    private class Joined(private val a: CharSequence, private val b: CharSequence, private val sep: Int) : CharSequence {
        override val length: Int get() = a.length + sep + b.length
        override fun get(index: Int): Char = when {
            index < a.length -> a[index]
            index < a.length + sep -> '\n'
            else -> b[index - a.length - sep]
        }
        override fun subSequence(startIndex: Int, endIndex: Int): CharSequence {
            val sb = StringBuilder(endIndex - startIndex)
            for (i in startIndex until endIndex) sb.append(get(i))
            return sb.toString()
        }
        override fun toString(): String = subSequence(0, length).toString()
    }
}
