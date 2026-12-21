package com.openui.lang

/**
 * lang-core parser/parser.ts: createStreamParser (StreamParser). Single owner, not thread-safe; the
 * [ParseResult]s it returns are immutable snapshots, safe to read on any thread.
 *
 * Frames are lang-core 1.3's, the finished one too: its statement scan counts brackets and `?`
 * untyped and on lines the batch split skips, so on malformed text a finished stream can differ from
 * the batch parse of the same text, as it does in lang-core; `complete` only stops holding back a
 * trailing `$name`.
 */
@OpenUIInternalApi
public class StreamParser internal constructor(private val library: Library) {
    private var buf = StringBuilder()
    private var pre = IncrementalPreprocess(buf)
    /** The previous cleaned text (for lang-core's watermark test after a rewrite). */
    private var prev: ChunkedText.Snapshot? = null
    private var prevLead = 0
    private var prevEnd = 0
    private var completedEnd = 0
    private var completed = StatementLog()

    // lang-core scanNewCompleted's state, kept so the scan resumes where it stopped (cleaned indexes).
    private var scanPos = 0
    private var depth = 0
    private var ternary = 0
    private var inStr = 0.toChar()
    private var esc = false
    private var stmtStart = 0
    private var peek = 0

    /** Feed the next chunk; pass `complete` once the stream has ended (lang-core push). */
    public fun push(chunk: String, complete: Boolean = false): ParseResult {
        buf.append(chunk)
        return currentResult(complete)
    }

    /** Set the full text: appended text continues the stream, anything else starts over (lang-core set). */
    public fun set(fullText: String, complete: Boolean = false): ParseResult {
        if (fullText.length < buf.length || !startsWithBuf(fullText)) reset()
        if (fullText.length > buf.length) buf.append(fullText, buf.length, fullText.length)
        return currentResult(complete)
    }

    /** The result with the stream ended (lang-core getResult(true)); computed per call, not terminal. */
    public fun finish(): ParseResult = currentResult(true)

    /** The current result without new data (lang-core getResult(false)). */
    public val result: ParseResult get() = currentResult(false)

    private fun startsWithBuf(s: String): Boolean {
        for (i in 0 until buf.length) if (s[i] != buf[i]) return false
        return true
    }

    /** lang-core reset; all storage is new, so earlier results stay valid. */
    private fun reset() {
        buf = StringBuilder()
        pre = IncrementalPreprocess(buf)
        prev = null
        prevLead = 0
        prevEnd = 0
        completedEnd = 0
        completed = StatementLog()
        restartScan()
    }

    private fun restartScan() {
        scanPos = completedEnd; depth = 0; ternary = 0; inStr = 0.toChar(); esc = false
        stmtStart = completedEnd; peek = completedEnd
    }

    /** lang-core refreshCleaned: a new cleaned text that no longer starts with the completed prefix resets them. */
    private fun refreshCleaned(): ChunkedText.Snapshot {
        val changed = pre.update()
        val lead = pre.lead
        val end = pre.trimEnd
        val snap = pre.text.snapshot()
        val p = prev
        // First cleaned index that may differ from the previous cleaned text.
        val from = if (p == null || lead != prevLead) 0 else if (changed == Int.MAX_VALUE) Int.MAX_VALUE else maxOf(0, changed - lead)
        if (from < completedEnd || end - lead < completedEnd) {
            var keep = p != null && end - lead >= completedEnd
            if (keep) for (i in from until completedEnd) if (snap[lead + i] != p!![prevLead + i]) { keep = false; break }
            if (!keep) { completedEnd = 0; completed = StatementLog() }
        }
        if (from < scanPos || from < completedEnd || scanPos < completedEnd || end - lead < scanPos) restartScan()
        prev = snap; prevLead = lead; prevEnd = end
        return snap
    }

    private fun addStmt(text: String) {
        val t = JsCoercion.trim(text)
        if (t.isEmpty()) return
        for (s in Statements.split(Lexer.tokenize(t))) completed.add(Parser.parseStatement(s))
    }

    /** lang-core parser.ts: scanNewCompleted, resumed from where the previous scan stopped, with the hoisted peek. */
    private fun scanNewCompleted(s: ChunkedText.Snapshot, lead: Int, n: Int): Int {
        var i = scanPos
        while (i < n) {
            val c = s[lead + i]
            if (esc) { esc = false; i++; continue }
            if (c == '\\' && inStr != 0.toChar()) { esc = true; i++; continue }
            if (inStr != 0.toChar()) { if (c == inStr) inStr = 0.toChar(); i++; continue }
            if (c == '"' || c == '\'') { inStr = c; i++; continue }
            if (c == '(' || c == '[' || c == '{') depth++
            else if (c == ')' || c == ']' || c == '}') depth = maxOf(0, depth - 1)
            else if (c == '?' && depth == 0) ternary++
            else if (c == ':' && depth == 0 && ternary > 0) ternary--
            else if (c == '\n' && depth <= 0 && ternary <= 0) {
                if (peek <= i) peek = i + 1
                while (peek < n && isScanSpace(s[lead + peek])) peek++
                val next = if (peek < n) s[lead + peek] else 0.toChar()
                if (next == '?' || (next == ':' && ternary > 0)) { i++; continue }
                addStmt(s.substring(lead + stmtStart, lead + i))
                stmtStart = i + 1
                completedEnd = i + 1
            }
            i++
        }
        scanPos = n
        return stmtStart
    }

    private fun isScanSpace(c: Char): Boolean = c == ' ' || c == '\t' || c == '\r' || c == '\n'

    private fun currentResult(complete: Boolean): ParseResult {
        val snap = refreshCleaned()
        val lead = pre.lead
        val n = pre.trimEnd - lead
        val pendingStart = scanNewCompleted(snap, lead, n)
        val log = completed.snapshot()
        val tail = if (complete) null else trailingStateName(buf)
        val lib = library
        // Everything below reads immutable snapshots only, on the first reader's thread.
        return ParseResult(lib) { build(lib, snap, lead, n, pendingStart, log, tail) }
    }

    /** lang-core currentResult, from snapshots. */
    private fun build(lib: Library, snap: ChunkedText.Snapshot, lead: Int, n: Int, pendingStart: Int,
                      log: StatementLog.Snapshot, tail: String?): Program {
        val pendingText = JsCoercion.trim(snap.substring(lead + minOf(pendingStart, n), lead + n))
        if (pendingText.isEmpty()) {
            if (log.count == 0) return Program.empty(lib, true)
            return Parser.buildResult(log.toMap(), false, log.count, lib, null)
        }
        return pending(log, pendingText, tail, lib)
    }

    /**
     * The pending statement overlaid on the completed ones (lang-core currentResult). `statementCount`
     * counts every completed statement, a redefined name each time, as lang-core's stream does.
     */
    private fun pending(log: StatementLog.Snapshot, pendingText: String, tail: String?, lib: Library): Program {
        val closed = Statements.autoClose(pendingText)
        val stmts = Statements.split(Lexer.tokenize(closed.text))
        if (stmts.isEmpty()) {
            if (log.count == 0) return Program.empty(lib, closed.wasIncomplete)
            return Parser.buildResult(log.toMap(), closed.wasIncomplete, log.count, lib, null)
        }
        val completedMap = log.toMap()
        val all = LinkedHashMap(completedMap)
        val pendingStmts = HashSet<Statement>()
        for (s in stmts) {
            if (completedMap.containsKey(s.id) && closed.wasIncomplete) continue
            val stmt = Parser.parseStatement(s)
            all[s.id] = stmt
            pendingStmts.add(stmt)
        }
        var tailName: String? = null
        if (tail != null && pendingText.endsWith(tail) && !occursEarlier(pendingText.substring(0, pendingText.length - tail.length), tail)) tailName = tail
        return Parser.buildResult(all, closed.wasIncomplete, log.count + stmts.size, lib,
            if (tailName != null) PartialRef(tailName, pendingStmts) else null)
    }

    /** `/\$\w+$/.exec(buf)`: the `$name` ending the raw text. */
    private fun trailingStateName(b: CharSequence): String? {
        var i = b.length
        while (i > 0 && JsCoercion.isAsciiWord(b[i - 1])) i--
        if (i == b.length || i == 0 || b[i - 1] != '$') return null
        return b.subSequence(i - 1, b.length).toString()
    }

    /** `new RegExp("\\" + tail + "(?!\\w)").test(text)`. */
    private fun occursEarlier(text: String, tail: String): Boolean {
        var from = 0
        while (true) {
            val at = text.indexOf(tail, from)
            if (at < 0) return false
            val end = at + tail.length
            if (end >= text.length || !JsCoercion.isAsciiWord(text[end])) return true
            from = at + 1
        }
    }
}

/**
 * The completed statements: an append-only log whose published prefix is never written again, so a
 * result snapshots it by (array, count) without copying. Derived map: first-insertion order, last
 * definition wins (JS Map.set).
 */
internal class StatementLog {
    private var items = arrayOfNulls<Statement>(16)
    private var size = 0

    fun add(s: Statement) {
        if (size == items.size) items = items.copyOf(size * 2)
        items[size++] = s
    }

    class Snapshot(private val items: Array<Statement?>, val count: Int) {
        fun toMap(): LinkedHashMap<String, Statement> {
            val m = LinkedHashMap<String, Statement>()
            for (i in 0 until count) { val s = items[i]!!; m[s.id] = s }
            return m
        }
    }

    fun snapshot(): Snapshot = Snapshot(items, size)
}

/**
 * Append-mostly text in fixed chunks. A [Snapshot] is an immutable view: positions below any
 * snapshot's length are never written again (a truncation below them moves to new storage, sharing
 * only whole chunks below the cut), so results built lazily on another thread read stable text.
 */
internal class ChunkedText {
    private var spine = arrayOfNulls<CharArray>(8)
    var length = 0
        private set
    /** Positions below this may be shared with a snapshot or another storage. */
    private var frozen = 0

    fun charAt(i: Int): Char = spine[i ushr SHIFT]!![i and MASK]

    fun append(c: Char) {
        val ci = length ushr SHIFT
        if (ci == spine.size) spine = spine.copyOf(ci * 2)
        var chunk = spine[ci]
        if (chunk == null) { chunk = CharArray(SIZE); spine[ci] = chunk }
        chunk[length and MASK] = c
        length++
    }

    fun append(s: CharSequence, from: Int, to: Int) { for (i in from until to) append(s[i]) }

    fun truncate(newLen: Int) {
        if (newLen >= length) return
        if (newLen < frozen) {
            // Copy-on-write: new spine; whole chunks below the cut are shared, the cut chunk is copied.
            val full = newLen ushr SHIFT
            val next = arrayOfNulls<CharArray>(maxOf(8, spine.size))
            for (k in 0 until full) next[k] = spine[k]
            if (newLen and MASK != 0) next[full] = spine[full]!!.copyOf()
            spine = next
            frozen = full shl SHIFT
        }
        length = newLen
    }

    fun snapshot(): Snapshot {
        if (length > frozen) frozen = length
        return Snapshot(spine, length)
    }

    class Snapshot(private val spine: Array<CharArray?>, val length: Int) {
        operator fun get(i: Int): Char = spine[i ushr SHIFT]!![i and MASK]
        fun substring(from: Int, to: Int): String {
            val sb = StringBuilder(to - from)
            var i = from
            while (i < to) {
                val chunk = spine[i ushr SHIFT]!!
                val off = i and MASK
                val take = minOf(to - i, SIZE - off)
                sb.append(chunk, off, take)
                i += take
            }
            return sb.toString()
        }
    }

    private companion object {
        const val SHIFT = 12
        const val SIZE = 1 shl SHIFT
        const val MASK = SIZE - 1
    }
}
