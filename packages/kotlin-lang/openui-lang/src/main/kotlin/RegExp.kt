package dev.openui.lang

/**
 * JavaScript `new RegExp(pattern).test(input)` with no flags (Annex B syntax, UTF-16 code units),
 * on a bounded backtracking VM (native; no host regex anywhere in the library). ES2025 pattern
 * modifiers `(?ims-ims:…)` apply inside their group (`i` uses the non-Unicode Canonicalize, `m`
 * line-terminator anchors, `s` a dot that matches everything); group names follow the JS identifier
 * rules (`\u` escapes, astral characters; ID_Start/ID_Continue by the platform's Unicode tables).
 *
 * Limits, shared with the Swift parser: a pattern longer than [MAX_PATTERN] or nesting
 * groups deeper than [MAX_GROUP_NESTING] is rejected; a match runs at most
 * `min(50_000 × (n + 1), 2_000_000)` steps (lookaround sub-runs included) and a backtrack stack of
 * 2^20 ints; the failure memo holds one packed key per visited branch point, at most 2,000,000
 * (a table of at most 2^22 longs, 32 MiB), and each new memo entry is charged one step. Work done
 * inside one step is charged too: per-start and per-iteration capture resets, each character a
 * backreference compares, and each entry a lookaround's cleanup touches, so the budget bounds time.
 * [test] returns null when the pattern is rejected (JS throws: the rule passes) or a limit is reached.
 *
 * The VM is one loop over an explicit stack: lookarounds are atomic sub-runs behind a barrier frame
 * and lookbehind bodies are compiled backward (ES direction). Loop counters are registers, never
 * unrolled; ES's empty-iteration rule applies once the count reaches `min`. A loop whose body can only
 * match empty is rewritten exactly (min 0: nothing; min ≥ 1: the body once). The memo records a
 * branch point's state as failed once both alternatives failed; the key packs exactly what the
 * future depends on: pc, position, the (capped) counter and iteration start of each enclosing loop
 * (a start only when the loop body can match empty), and the capture slots a backreference can still
 * read (backward liveness, where a save or a per-iteration capture reset kills a slot). A state whose
 * key does not fit 63 bits is not memoized.
 */
internal object RegExp {
    const val MAX_PATTERN: Int = 32768
    const val MAX_GROUP_NESTING: Int = 32
    const val STEPS_PER_UNIT: Long = 50_000
    const val MAX_STEPS: Long = 2_000_000
    const val MAX_STACK_INTS: Int = 1 shl 20
    const val MAX_MEMO_ENTRIES: Int = 2_000_000
    /** Liveness bounds: instructions × referenced groups, and bit-words processed over all passes. */
    private const val LIVENESS_CELLS: Long = 1_000_000
    private const val LIVENESS_WORK: Long = 20_000_000
    /** A slot list too long for a 63-bit key: the state is never memoized. */
    private val TOO_MANY_SLOTS = IntArray(64)

    /** True or false as JS answers, or null when JS rejects the pattern or a limit is reached. */
    fun test(pattern: String, input: String): Boolean? {
        if (pattern.length > MAX_PATTERN) return null
        val program = Compiler.compile(pattern) ?: return null
        return Vm(program, input).run()
    }

    // ─── Syntax tree ───

    private sealed class Node {
        class Empty : Node()
        class Chr(val c: Int, val icase: Boolean) : Node()
        /** Sorted, disjoint [lo, hi] pairs. Without `icase` already negated; under `icase` `negate` applies after case folding. */
        class Cls(val ranges: IntArray, val negate: Boolean, val icase: Boolean) : Node()
        class Bol(val multiline: Boolean) : Node()
        class Eol(val multiline: Boolean) : Node()
        class WordB(val negate: Boolean) : Node()
        /** `groups`: one for `\N`; every group of a name for `\k<name>` (at most one of them can participate). */
        class Backref(val groups: IntArray, val icase: Boolean) : Node()
        class Named(val name: String, val icase: Boolean) : Node()  // `\k<name>`, resolved after parsing
        class Group(val index: Int, val body: Node) : Node()  // index 0: non-capturing
        class Look(val ahead: Boolean, val negate: Boolean, val body: Node) : Node()
        class Alt(val items: List<Node>) : Node()
        class Seq(val items: List<Node>) : Node()
        class Repeat(val body: Node, val min: Int, val max: Int, val greedy: Boolean, val firstGroup: Int, val groupCount: Int) : Node()
    }

    private const val INF = Int.MAX_VALUE

    private class SyntaxError : RuntimeException() {
        override fun fillInStackTrace(): Throwable = this
    }

    // ─── Character sets ───

    private object Sets {
        val DIGIT = intArrayOf('0'.code, '9'.code)
        val WORD = intArrayOf('0'.code, '9'.code, 'A'.code, 'Z'.code, '_'.code, '_'.code, 'a'.code, 'z'.code)
        val SPACE = intArrayOf(9, 13, 32, 32, 160, 160, 5760, 5760, 8192, 8202, 8232, 8233, 8239, 8239, 8287, 8287, 12288, 12288, 65279, 65279)
        val DOT_NEG = intArrayOf(10, 10, 13, 13, 8232, 8233)
        val ALL = intArrayOf(0, 0xFFFF)

        fun normalize(pairs: IntArray): IntArray {
            val n = pairs.size / 2
            if (n == 0) return pairs
            val idx = (0 until n).sortedWith(Comparator { a, b -> Integer.compare(pairs[2 * a], pairs[2 * b]) })
            val out = IntArrayList(pairs.size)
            for (i in idx) {
                val lo = pairs[2 * i]
                val hi = pairs[2 * i + 1]
                if (out.size > 0 && lo <= out[out.size - 1] + 1) { if (hi > out[out.size - 1]) out[out.size - 1] = hi }
                else { out.add(lo); out.add(hi) }
            }
            return out.toArray()
        }

        fun negate(pairs: IntArray): IntArray {
            val p = normalize(pairs)
            val out = IntArrayList(p.size + 2)
            var next = 0
            var i = 0
            while (i < p.size) {
                if (p[i] > next) { out.add(next); out.add(p[i] - 1) }
                next = p[i + 1] + 1
                i += 2
            }
            if (next <= 0xFFFF) { out.add(next); out.add(0xFFFF) }
            return out.toArray()
        }

        fun contains(set: IntArray, c: Int): Boolean {
            var lo = 0
            var hi = set.size / 2 - 1
            while (lo <= hi) {
                val mid = (lo + hi) ushr 1
                if (c < set[2 * mid]) hi = mid - 1 else if (c > set[2 * mid + 1]) lo = mid + 1 else return true
            }
            return false
        }
    }

    // ─── Non-Unicode case folding (ES Canonicalize with ignoreCase, no u/v flag) ───

    /**
     * Canonicalize for every code unit (JS `toUpperCase` of the one unit; a unit whose upper case is
     * not one unit, or a non-ASCII unit whose upper case is ASCII, is its own value), and the units
     * grouped by canonical value. Built once, on first use of `i`; immutable afterwards.
     */
    private class CaseFolding {
        val canon = CharArray(0x10000)
        /** Members of the group with canonical value g are order[start[g] until start[g + 1]]. */
        val start = IntArray(0x10001)
        val order = CharArray(0x10000)

        init {
            for (c in 0 until 0x10000) {
                val u = String(charArrayOf(c.toChar())).uppercase()
                canon[c] = if (u.length != 1) c.toChar() else { val cu = u[0].code; if (c >= 128 && cu < 128) c.toChar() else u[0] }
            }
            val counts = IntArray(0x10001)
            for (c in 0 until 0x10000) counts[canon[c].code + 1]++
            for (v in 1..0x10000) counts[v] += counts[v - 1]
            System.arraycopy(counts, 0, start, 0, 0x10001)
            val fill = counts.copyOf(0x10000)
            for (c in 0 until 0x10000) order[fill[canon[c].code]++] = c.toChar()
        }
    }

    private val folding: CaseFolding by lazy { CaseFolding() }

    private fun canonicalize(c: Int): Int = folding.canon[c].code

    /** ES CharSetMatcher under ignoreCase: some member of `set` has the canonical value of `c`. */
    private fun containsCanon(set: IntArray, c: Int): Boolean {
        val f = folding
        val g = f.canon[c].code
        for (k in f.start[g] until f.start[g + 1]) if (Sets.contains(set, f.order[k].code)) return true
        return false
    }

    private fun isLineTerminator(c: Int): Boolean = c == 10 || c == 13 || c == 0x2028 || c == 0x2029

    /** JS RegExpIdentifierName characters (ID_Start / ID_Continue, `$`, `_`, ZWNJ, ZWJ), by the JVM's Unicode tables. */
    private fun isIdStart(cp: Int): Boolean = cp == '$'.code || cp == '_'.code || Character.isUnicodeIdentifierStart(cp)
    private fun isIdPart(cp: Int): Boolean = cp == '$'.code || cp == 0x200C || cp == 0x200D ||
        (Character.isUnicodeIdentifierPart(cp) && !Character.isIdentifierIgnorable(cp))

    // ─── Parser (recursive descent, bounded by MAX_GROUP_NESTING) ───

    private class Parser(val p: String) {
        var i = 0
        var groupCount = 0
        /** Each name's groups with the (disjunction, alternative) path enclosing them, outermost first. */
        val names = HashMap<String, ArrayList<Pair<Int, IntArray>>>()
        private var disjunctions = 0
        private val path = IntArrayList()

        /** ES2025: a repeated name is allowed only where the groups cannot both participate. */
        fun declareName(name: String, index: Int) {
            val here = path.toArray()
            val list = names[name]
            if (list == null) { names[name] = arrayListOf(Pair(index, here)); return }
            for ((_, other) in list) if (mightBothParticipate(other, here)) fail()
            list.add(Pair(index, here))
        }

        /** Two groups can both participate unless they sit in different alternatives of one disjunction. */
        private fun mightBothParticipate(a: IntArray, b: IntArray): Boolean {
            var k = 0
            while (k + 1 < a.size && k + 1 < b.size) {
                if (a[k] != b[k]) return true
                if (a[k + 1] != b[k + 1]) return false
                k += 2
            }
            return true
        }
        var hasNamed = false
        var totalGroups = 0
        var depth = 0
        /** Pattern modifiers in force: F_I, F_M, F_S. */
        var flags = 0

        val icase: Boolean get() = flags and F_I != 0
        fun chr(c: Int): Node = Node.Chr(c, icase)
        /** A set; `negate` applies after case folding under `i` (ES CharSetMatcher), else up front. */
        fun cls(set: IntArray, negate: Boolean): Node =
            if (!icase) Node.Cls(if (negate) Sets.negate(set) else Sets.normalize(set), false, false)
            else Node.Cls(Sets.normalize(set), negate, true)

        fun fail(): Nothing = throw SyntaxError()
        fun peek(k: Int = 0): Int = if (i + k < p.length) p[i + k].code else -1
        fun eof(): Boolean = i >= p.length

        /** Count capturing groups and names first: `\N` and `\k` depend on the whole pattern. */
        fun prescan() {
            var j = 0
            var inClass = false
            while (j < p.length) {
                val c = p[j]
                if (c == '\\') { j += 2; continue }
                if (inClass) { if (c == ']') inClass = false; j++; continue }
                if (c == '[') { inClass = true; j++; continue }
                if (c == '(') {
                    if (j + 1 < p.length && p[j + 1] == '?') {
                        if (j + 2 < p.length && p[j + 2] == '<' && j + 3 < p.length && p[j + 3] != '=' && p[j + 3] != '!') { totalGroups++; hasNamed = true }
                    } else totalGroups++
                }
                j++
            }
        }

        fun parse(): Node {
            prescan()
            val n = disjunction()
            if (!eof()) fail() // a stray ')'
            return n
        }

        fun disjunction(): Node {
            val id = disjunctions++
            var alt = 0
            path.add(id); path.add(alt)
            val alts = ArrayList<Node>()
            alts.add(alternative())
            while (peek() == '|'.code) { i++; path[path.size - 1] = ++alt; alts.add(alternative()) }
            path.removeLast(); path.removeLast()
            return if (alts.size == 1) alts[0] else Node.Alt(alts)
        }

        fun alternative(): Node {
            val items = ArrayList<Node>()
            while (!eof() && peek() != '|'.code && peek() != ')'.code) items.add(term())
            return when (items.size) { 0 -> Node.Empty(); 1 -> items[0]; else -> Node.Seq(items) }
        }

        fun term(): Node {
            val c = peek()
            val groupsBefore = groupCount
            // Assertions that cannot be quantified.
            if (c == '^'.code) { i++; noQuantifier(); return Node.Bol(flags and F_M != 0) }
            if (c == '$'.code) { i++; noQuantifier(); return Node.Eol(flags and F_M != 0) }
            if (c == '\\'.code && (peek(1) == 'b'.code || peek(1) == 'B'.code)) { val neg = peek(1) == 'B'.code; i += 2; noQuantifier(); return Node.WordB(neg) }
            if (c == '('.code && peek(1) == '?'.code && peek(2) == '<'.code && (peek(3) == '='.code || peek(3) == '!'.code)) {
                val negate = peek(3) == '!'.code
                i += 4
                val body = groupBody()
                noQuantifier()
                return Node.Look(false, negate, body)
            }
            val atom = atom()
            return quantified(atom, groupsBefore)
        }

        fun noQuantifier() {
            val c = peek()
            if (c == '*'.code || c == '+'.code || c == '?'.code) fail()
            if (c == '{'.code && bracedQuantifier(false) != null) fail()
        }

        /** `{n}`, `{n,}`, `{n,m}` at i: [min, max], or null when not a quantifier. Consumes it when `consume`. */
        fun bracedQuantifier(consume: Boolean): IntArray? {
            var j = i + 1
            fun num(): Int? {
                val s = j
                var v = 0L
                while (j < p.length && p[j] in '0'..'9') { v = minOf(v * 10 + (p[j] - '0'), INF.toLong()); j++ }
                return if (j == s) null else v.toInt()
            }
            val min = num() ?: return null
            var max = min
            if (j < p.length && p[j] == ',') {
                j++
                max = num() ?: INF
            }
            if (j >= p.length || p[j] != '}') return null
            j++
            if (consume) i = j
            return intArrayOf(min, max)
        }

        fun quantified(atom: Node, groupsBefore: Int): Node {
            val c = peek()
            var min: Int
            var max: Int
            when (c) {
                '*'.code -> { i++; min = 0; max = INF }
                '+'.code -> { i++; min = 1; max = INF }
                '?'.code -> { i++; min = 0; max = 1 }
                '{'.code -> {
                    val q = bracedQuantifier(true) ?: return atom
                    min = q[0]; max = q[1]
                    if (min > max) fail()
                }
                else -> return atom
            }
            var greedy = true
            if (peek() == '?'.code) { i++; greedy = false }
            return Node.Repeat(atom, min, max, greedy, groupsBefore + 1, groupCount - groupsBefore)
        }

        fun groupBody(): Node {
            depth++
            if (depth > MAX_GROUP_NESTING) fail()
            val body = disjunction()
            if (peek() != ')'.code) fail()
            i++
            depth--
            return body
        }

        fun atom(): Node {
            val c = peek()
            when (c) {
                '.'.code -> { i++; return cls(if (flags and F_S != 0) Sets.ALL else Sets.negate(Sets.DOT_NEG), false) }
                '('.code -> return group()
                '['.code -> return charClass()
                '\\'.code -> return atomEscape()
                '*'.code, '+'.code, '?'.code -> fail()
                ')'.code, '|'.code -> fail()
                '{'.code -> { if (bracedQuantifier(false) != null) fail(); i++; return chr(c) }
            }
            i++
            return chr(c)
        }

        fun group(): Node {
            i++ // (
            if (peek() == '?'.code) {
                when (peek(1)) {
                    ':'.code -> { i += 2; return Node.Group(0, groupBody()) }
                    '='.code, '!'.code -> {
                        val negate = peek(1) == '!'.code
                        i += 2
                        return Node.Look(true, negate, groupBody())
                    }
                    '<'.code -> {
                        i += 2
                        val name = groupName()
                        val index = ++groupCount
                        declareName(name, index)
                        return Node.Group(index, groupBody())
                    }
                    else -> return modifierGroup()
                }
            }
            val index = ++groupCount
            return Node.Group(index, groupBody())
        }

        /** `(?ims-ims:…)`, at `?`: the flags apply inside the group only (ES2025 pattern modifiers). */
        fun modifierGroup(): Node {
            i++ // ?
            var add = 0
            var remove = 0
            var seenDash = false
            while (true) {
                val c = peek()
                val bit = when (c) { 'i'.code -> F_I; 'm'.code -> F_M; 's'.code -> F_S; else -> 0 }
                if (bit != 0) {
                    if ((add or remove) and bit != 0) fail()
                    if (seenDash) remove = remove or bit else add = add or bit
                    i++
                    continue
                }
                if (c == '-'.code && !seenDash) { seenDash = true; i++; continue }
                if (c == ':'.code) break
                fail()
            }
            if (seenDash && add == 0 && remove == 0) fail()
            i++ // :
            val saved = flags
            flags = (flags or add) and remove.inv()
            val body = groupBody()
            flags = saved
            return Node.Group(0, body)
        }

        /** A group name after `<`, through `>` (JS RegExpIdentifierName: `\u` escapes and astral characters allowed). */
        fun groupName(): String {
            val sb = StringBuilder()
            var count = 0
            while (true) {
                if (eof()) fail()
                if (peek() == '>'.code) break
                val cp: Int
                if (peek() == '\\'.code) {
                    i++
                    if (peek() != 'u'.code) fail()
                    i++
                    cp = unicodeEscapeInName()
                } else {
                    cp = p.codePointAt(i)
                    i += Character.charCount(cp)
                }
                if (!(if (count == 0) isIdStart(cp) else isIdPart(cp))) fail()
                sb.appendCodePoint(cp)
                count++
            }
            if (count == 0) fail()
            i++ // >
            return sb.toString()
        }

        /** After `\u` in a group name: `{hex}`, `XXXX`, or a `\uLEAD\uTRAIL` pair. */
        fun unicodeEscapeInName(): Int {
            if (peek() == '{'.code) {
                i++
                var v = 0
                var digits = 0
                while (peek() != '}'.code) {
                    val d = if (peek() < 0) -1 else JsCoercion.hexDigit(peek().toChar())
                    if (d < 0) fail()
                    v = v * 16 + d
                    if (v > 0x10FFFF) fail()
                    digits++
                    i++
                }
                if (digits == 0) fail()
                i++
                return v
            }
            val v = hex(4)
            if (v < 0) fail()
            i += 4
            if (v in 0xD800..0xDBFF && peek() == '\\'.code && peek(1) == 'u'.code) {
                val save = i
                i += 2
                val t = hex(4)
                if (t in 0xDC00..0xDFFF) { i += 4; return 0x10000 + ((v - 0xD800) shl 10) + (t - 0xDC00) }
                i = save
            }
            return v
        }

        fun hex(len: Int): Int {
            if (i + len > p.length) return -1
            var v = 0
            for (k in 0 until len) {
                val d = Character.digit(p[i + k], 16)
                if (d < 0 || p[i + k].code > 0x7F) return -1
                v = v * 16 + d
            }
            return v
        }

        /** A character escape after `\` (shared by atoms and classes); the code unit. */
        fun characterEscape(inClass: Boolean): Int {
            val c = peek()
            i++
            return when (c) {
                't'.code -> 9
                'n'.code -> 10
                'v'.code -> 11
                'f'.code -> 12
                'r'.code -> 13
                'c'.code -> {
                    val l = peek()
                    if ((l in 'a'.code..'z'.code) || (l in 'A'.code..'Z'.code) || (inClass && ((l in '0'.code..'9'.code) || l == '_'.code))) { i++; l % 32 }
                    else { i--; '\\'.code } // Annex B: `\c` is a backslash, then `c`
                }
                'x'.code -> { val v = hex(2); if (v < 0) 'x'.code else { i += 2; v } }
                'u'.code -> { val v = hex(4); if (v < 0) 'u'.code else { i += 4; v } }
                '0'.code, '1'.code, '2'.code, '3'.code, '4'.code, '5'.code, '6'.code, '7'.code -> {
                    // Legacy octal escape.
                    var v = c - '0'.code
                    if (peek() in '0'.code..'7'.code) {
                        v = v * 8 + (peek() - '0'.code); i++
                        if (c <= '3'.code && peek() in '0'.code..'7'.code) { v = v * 8 + (peek() - '0'.code); i++ }
                    }
                    v
                }
                -1 -> fail()
                else -> c // identity escape (including 8 and 9)
            }
        }

        fun atomEscape(): Node {
            i++ // \
            val c = peek()
            if (c == -1) fail()
            if (c in '1'.code..'9'.code) {
                val start = i
                var v = 0L
                while (peek() in '0'.code..'9'.code) { v = minOf(v * 10 + (peek() - '0'.code), INF.toLong()); i++ }
                if (v <= totalGroups) return Node.Backref(intArrayOf(v.toInt()), icase)
                i = start
                return chr(characterEscape(false))
            }
            if (c == 'k'.code) {
                if (!hasNamed) { i++; return chr('k'.code) }
                i++
                if (peek() != '<'.code) fail()
                i++
                val name = groupName()
                return Node.Named(name, icase)
            }
            classEscape(c)?.let { i++; return cls(it, false) }
            return chr(characterEscape(false))
        }

        fun classEscape(c: Int): IntArray? = when (c) {
            'd'.code -> Sets.DIGIT
            'D'.code -> Sets.negate(Sets.DIGIT)
            'w'.code -> Sets.WORD
            'W'.code -> Sets.negate(Sets.WORD)
            's'.code -> Sets.SPACE
            'S'.code -> Sets.negate(Sets.SPACE)
            else -> null
        }

        /** One class atom: a single code unit (>= 0), or a set via `out` (returns -1). */
        fun classAtom(out: Array<IntArray?>): Int {
            val c = peek()
            if (c == -1) fail()
            if (c != '\\'.code) { i++; return c }
            i++
            val e = peek()
            if (e == -1) fail()
            classEscape(e)?.let { i++; out[0] = it; return -1 }
            if (e == 'b'.code) { i++; return 8 }
            if (e == '-'.code) { i++; return '-'.code }
            if (e == 'k'.code && hasNamed) fail()
            if (e in '8'.code..'9'.code) { i++; return e }
            return characterEscape(true)
        }

        fun charClass(): Node {
            i++ // [
            var negate = false
            if (peek() == '^'.code) { negate = true; i++ }
            val ranges = IntArrayList()
            val holder = arrayOfNulls<IntArray>(1)
            while (true) {
                if (eof()) fail()
                if (peek() == ']'.code) { i++; break }
                holder[0] = null
                val a = classAtom(holder)
                val aSet = holder[0]
                if (peek() == '-'.code && peek(1) != ']'.code && peek(1) != -1) {
                    i++
                    holder[0] = null
                    val b = classAtom(holder)
                    val bSet = holder[0]
                    if (aSet != null || bSet != null) {
                        // Annex B: a range with a class escape is the union with a literal '-'.
                        if (aSet != null) for (x in aSet) ranges.add(x) else { ranges.add(a); ranges.add(a) }
                        ranges.add('-'.code); ranges.add('-'.code)
                        if (bSet != null) for (x in bSet) ranges.add(x) else { ranges.add(b); ranges.add(b) }
                        continue
                    }
                    if (a > b) fail()
                    ranges.add(a); ranges.add(b)
                    continue
                }
                if (aSet != null) for (x in aSet) ranges.add(x) else { ranges.add(a); ranges.add(a) }
            }
            return cls(ranges.toArray(), negate)
        }
    }

    // ─── Program ───

    private const val CHAR = 0
    private const val CLASS = 1
    private const val BOL = 2
    private const val EOL = 3
    private const val WORDB = 4
    private const val NWORDB = 5
    private const val SPLIT = 6        // a: first, b: second
    private const val JMP = 7          // a
    private const val SAVE = 8         // a: slot
    private const val BACKREF = 9      // a: index in refs (its groups), b: 1 under ignoreCase
    private const val LOOP_INIT = 10   // a: loop
    private const val LOOP_TEST = 11   // a: loop, b: body pc, c: exit pc
    private const val LOOP_END = 12    // a: loop, b: test pc
    private const val LOOK = 13        // a: kind (bit0 negate, bit1 behind), b: body pc, c: next pc
    private const val LOOK_MATCH = 14  // a: next pc of its LOOK (for liveness)
    private const val MATCH = 15
    private const val CHAR_I = 16      // a: canonical code unit (ignoreCase)

    private const val F_I = 1
    private const val F_M = 2
    private const val F_S = 4

    private class Loop(val min: Int, val max: Int, val greedy: Boolean, val firstGroup: Int, val groupCount: Int, val needsStart: Boolean)

    private class Program(
        val op: IntArray, val a: IntArray, val b: IntArray, val c: IntArray, val back: BooleanArray,
        val classes: List<IntArray>, val loops: List<Loop>, val groups: Int,
        /** The groups each backreference reads. */
        val refs: List<IntArray>,
        /** Loops whose body contains each pc (innermost last). */
        val enclosing: Array<IntArray>,
        /** Capture slots a backreference may still read at each pc. */
        val liveSlots: Array<IntArray>,
    )

    private object Compiler {
        fun compile(pattern: String): Program? {
            val parser = Parser(pattern)
            val tree = try { resolve(parser.parse(), parser.names) } catch (e: SyntaxError) { return null }
            val e = Emitter(parser.groupCount)
            e.emit(tree, false)
            e.add(MATCH, 0, 0, 0, false)
            return e.finish()
        }

        /** Replace named references (recursion depth is bounded by MAX_GROUP_NESTING). */
        private fun resolve(n: Node, names: Map<String, List<Pair<Int, IntArray>>>): Node = when (n) {
            is Node.Named -> Node.Backref((names[n.name] ?: throw SyntaxError()).map { it.first }.toIntArray(), n.icase)
            is Node.Group -> Node.Group(n.index, resolve(n.body, names))
            is Node.Look -> Node.Look(n.ahead, n.negate, resolve(n.body, names))
            is Node.Alt -> Node.Alt(n.items.map { resolve(it, names) })
            is Node.Seq -> Node.Seq(n.items.map { resolve(it, names) })
            is Node.Repeat -> Node.Repeat(resolve(n.body, names), n.min, n.max, n.greedy, n.firstGroup, n.groupCount)
            else -> n
        }
    }

    /** Static widths: (min, max) code units a node can consume; max INF when unbounded. */
    private fun minWidth(n: Node): Long = when (n) {
        is Node.Chr, is Node.Cls -> 1
        is Node.Group -> minWidth(n.body)
        is Node.Alt -> n.items.minOf { minWidth(it) }
        is Node.Seq -> n.items.sumOf { minWidth(it) }
        is Node.Repeat -> minOf(minWidth(n.body) * n.min, INF.toLong())
        else -> 0
    }

    private fun maxWidth(n: Node): Long = when (n) {
        is Node.Chr, is Node.Cls -> 1
        is Node.Backref -> INF.toLong()
        is Node.Group -> maxWidth(n.body)
        is Node.Alt -> n.items.maxOf { maxWidth(it) }
        is Node.Seq -> minOf(n.items.sumOf { maxWidth(it) }, INF.toLong())
        is Node.Repeat -> { val w = maxWidth(n.body); if (w == 0L || n.max == 0) 0 else if (n.max == INF) INF.toLong() else minOf(w * n.max, INF.toLong()) }
        else -> 0
    }

    private class Emitter(val groups: Int) {
        val op = IntArrayList(); val a = IntArrayList(); val b = IntArrayList(); val c = IntArrayList()
        val back = ArrayList<Boolean>()
        val classes = ArrayList<IntArray>()
        val refs = ArrayList<IntArray>()
        val loops = ArrayList<Loop>()
        /** For each loop: [first pc of its region, end pc exclusive]. */
        val loopRegions = ArrayList<IntArray>()
        val lookMatches = ArrayList<Int>()

        fun add(o: Int, x: Int, y: Int, z: Int, bk: Boolean): Int {
            op.add(o); a.add(x); b.add(y); c.add(z); back.add(bk)
            return op.size - 1
        }

        val pc: Int get() = op.size

        fun emit(n: Node, backward: Boolean) {
            when (n) {
                is Node.Empty -> {}
                is Node.Chr -> if (n.icase) add(CHAR_I, canonicalize(n.c), 0, 0, backward) else add(CHAR, n.c, 0, 0, backward)
                is Node.Cls -> { classes.add(n.ranges); add(CLASS, classes.size - 1, (if (n.icase) 1 else 0) or (if (n.negate) 2 else 0), 0, backward) }
                is Node.Bol -> add(BOL, if (n.multiline) 1 else 0, 0, 0, backward)
                is Node.Eol -> add(EOL, if (n.multiline) 1 else 0, 0, 0, backward)
                is Node.WordB -> add(if (n.negate) NWORDB else WORDB, 0, 0, 0, backward)
                is Node.Backref -> { refs.add(n.groups); add(BACKREF, refs.size - 1, if (n.icase) 1 else 0, 0, backward) }
                is Node.Named -> throw IllegalStateException()
                is Node.Group -> {
                    if (n.index == 0) emit(n.body, backward)
                    else {
                        // Backward: the end is saved first (ES: a group matched right to left).
                        add(SAVE, 2 * n.index + (if (backward) 1 else 0), 0, 0, backward)
                        emit(n.body, backward)
                        add(SAVE, 2 * n.index + (if (backward) 0 else 1), 0, 0, backward)
                    }
                }
                is Node.Seq -> if (backward) for (k in n.items.indices.reversed()) emit(n.items[k], true) else for (x in n.items) emit(x, false)
                is Node.Alt -> {
                    val jumps = ArrayList<Int>()
                    for ((k, item) in n.items.withIndex()) {
                        if (k < n.items.size - 1) {
                            val split = add(SPLIT, 0, 0, 0, backward)
                            a.set(split, pc)
                            emit(item, backward)
                            jumps.add(add(JMP, 0, 0, 0, backward))
                            b.set(split, pc)
                        } else emit(item, backward)
                    }
                    for (j in jumps) a.set(j, pc)
                }
                is Node.Look -> {
                    val look = add(LOOK, (if (n.negate) 1 else 0) or (if (n.ahead) 0 else 2), 0, 0, backward)
                    b.set(look, pc)
                    emit(n.body, !n.ahead)
                    val m = add(LOOK_MATCH, 0, 0, 0, backward)
                    lookMatches.add(m)
                    c.set(look, pc)
                    a.set(m, pc)
                }
                is Node.Repeat -> repeat(n, backward)
            }
        }

        private fun repeat(n: Node.Repeat, backward: Boolean) {
            if (n.max == 0) return
            if (maxWidth(n.body) == 0L) {
                // Exact rewrite: every iteration is empty. min 0: ES rejects each one; min ≥ 1: all alike.
                if (n.min >= 1) emit(n.body, backward)
                return
            }
            if (n.min == 1 && n.max == 1) { emit(n.body, backward); return }
            val id = loops.size
            loops.add(Loop(n.min, n.max, n.greedy, n.firstGroup, n.groupCount, minWidth(n.body) == 0L))
            val region = intArrayOf(0, 0)
            loopRegions.add(region)
            add(LOOP_INIT, id, 0, 0, backward)
            val test = add(LOOP_TEST, id, 0, 0, backward)
            region[0] = test
            b.set(test, pc)
            emit(n.body, backward)
            add(LOOP_END, id, test, 0, backward)
            region[1] = pc
            c.set(test, pc)
        }

        fun finish(): Program {
            val size = op.size
            val enclosing = enclosingLoops(size)
            return Program(op.toArray(), a.toArray(), b.toArray(), c.toArray(), back.toBooleanArray(), classes, loops, groups, refs,
                enclosing, liveness(size))
        }

        /**
         * The loops whose region [start, end) holds each pc, outermost first. Regions nest like the
         * pattern's groups, so one sweep with a stack of open regions is linear; pcs between two region
         * boundaries share one array. A region that does not nest (never emitted) falls back to the scan.
         */
        private fun enclosingLoops(size: Int): Array<IntArray> {
            val none = IntArray(0)
            val ids = loopRegions.indices.filter { loopRegions[it][0] < loopRegions[it][1] }
                .sortedWith(Comparator { x, y ->
                    val c = Integer.compare(loopRegions[x][0], loopRegions[y][0])
                    if (c != 0) c else Integer.compare(loopRegions[y][1], loopRegions[x][1])
                })
            val out = arrayOfNulls<IntArray>(size)
            val open = IntArrayList()
            var current = none
            var k = 0
            for (pc in 0 until size) {
                var changed = false
                while (open.isNotEmpty() && loopRegions[open[open.size - 1]][1] <= pc) { open.removeLast(); changed = true }
                while (k < ids.size && loopRegions[ids[k]][0] <= pc) {
                    val r = ids[k++]
                    if (loopRegions[r][1] <= pc) continue
                    if (open.isNotEmpty() && loopRegions[r][1] > loopRegions[open[open.size - 1]][1]) return enclosingByScan(size)
                    open.add(r)
                    changed = true
                }
                if (changed) current = if (open.isEmpty()) none else open.toArray()
                out[pc] = current
            }
            return out.requireNoNulls()
        }

        private fun enclosingByScan(size: Int): Array<IntArray> = Array(size) { pcI ->
            val list = IntArrayList()
            for ((id, r) in loopRegions.withIndex()) if (pcI >= r[0] && pcI < r[1]) list.add(id)
            list.toArray()
        }

        /** Backward dataflow: capture slots a backreference may read before a save or reset kills them. */
        /**
         * Capture slots a backreference can still read, per branch point (SPLIT, LOOP_TEST), by backward
         * dataflow over the groups some backreference reads (dense indexes). Bounded: when
         * instructions × referenced groups or the fixed-point work passes a cap, every branch point gets
         * the over-size sentinel, so nothing is memoized (answers are unchanged; the step budget rules).
         */
        private fun liveness(size: Int): Array<IntArray> {
            val none = IntArray(0)
            val refIndex = IntArray(groups + 1) { -1 }
            val refGroups = IntArrayList()
            for (p in 0 until size) if (op[p] == BACKREF) for (g in refs[a[p]]) if (refIndex[g] < 0) { refIndex[g] = refGroups.size; refGroups.add(g) }
            if (refGroups.size == 0) return Array(size) { none }
            val slots = 2 * refGroups.size
            val isBranch = { p: Int -> op[p] == SPLIT || op[p] == LOOP_TEST }
            if (size.toLong() * refGroups.size > LIVENESS_CELLS) return Array(size) { if (isBranch(it)) TOO_MANY_SLOTS else none }
            val words = (slots + 63) / 64
            var work = 0L
            val live = arrayOfNulls<java.util.BitSet>(size)
            val empty = java.util.BitSet(0)
            val next = java.util.BitSet(slots)
            val body = java.util.BitSet(slots)
            var changed = true
            while (changed) {
                changed = false
                work += size.toLong() * words
                if (work > LIVENESS_WORK) return Array(size) { if (isBranch(it)) TOO_MANY_SLOTS else none }
                for (p in size - 1 downTo 0) {
                    next.clear()
                    when (op[p]) {
                        LOOP_TEST -> {
                            // Entering the body clears the loop's groups; only the body edge kills them.
                            val l = loops[a[p]]
                            body.clear(); body.or(live[b[p]] ?: empty)
                            for (g in l.firstGroup until l.firstGroup + l.groupCount) {
                                val r = refIndex[g]
                                if (r >= 0) { body.clear(2 * r); body.clear(2 * r + 1) }
                            }
                            next.or(body)
                            if (c[p] < size) next.or(live[c[p]] ?: empty)
                        }
                        else -> {
                            for (sc in successors(p)) if (sc in 0 until size) next.or(live[sc] ?: empty)
                            if (op[p] == SAVE) { val r = refIndex[a[p] / 2]; if (r >= 0) next.clear(2 * r + (a[p] and 1)) }
                            if (op[p] == BACKREF) for (g in refs[a[p]]) { val r = refIndex[g]; next.set(2 * r); next.set(2 * r + 1) }
                        }
                    }
                    val cur = live[p]
                    if (if (cur == null) !next.isEmpty else cur != next) { live[p] = next.clone() as java.util.BitSet; changed = true }
                }
            }
            return Array(size) { p ->
                val set = live[p]
                if (!isBranch(p) || set == null || set.isEmpty) none
                else if (set.cardinality() > 62) TOO_MANY_SLOTS
                else {
                    val list = IntArrayList()
                    var bit = set.nextSetBit(0)
                    while (bit >= 0) { list.add(2 * refGroups[bit / 2] + (bit and 1)); bit = set.nextSetBit(bit + 1) }
                    list.toArray()
                }
            }
        }

        private fun successors(p: Int): IntArray = when (op[p]) {
            SPLIT -> intArrayOf(a[p], b[p])
            JMP -> intArrayOf(a[p])
            LOOP_TEST -> intArrayOf(b[p], c[p])
            LOOP_END -> intArrayOf(b[p])
            LOOK -> intArrayOf(b[p], c[p])
            LOOK_MATCH -> intArrayOf(a[p])
            MATCH -> IntArray(0)
            else -> intArrayOf(p + 1)
        }
    }

    // ─── VM ───

    private const val E_BRANCH = 0  // pc, pos
    private const val E_CAP = 1     // slot, old
    private const val E_REG = 2     // register, old
    private const val E_MARK = 3    // key hi, key lo
    private const val E_BARRIER = 4 // kind, next pc, pos

    private class Budget : RuntimeException() {
        override fun fillInStackTrace(): Throwable = this
    }

    private class Vm(val prog: Program, val s: String) {
        val n = s.length
        val caps = IntArray(2 * (prog.groups + 1)) { -1 }
        /** Per loop: count at 2L, iteration start at 2L+1. */
        val regs = IntArray(2 * prog.loops.size)
        var stack = IntArray(256)
        var sp = 0
        val barriers = IntArrayList()
        var steps = 0L
        val maxSteps = minOf(STEPS_PER_UNIT * (n + 1), MAX_STEPS)
        val memo = FailureMemo()
        val posBits = bits(n.toLong() + 1)
        val pcBits = bits(prog.op.size.toLong())
        /** Per pc: whether its key fits 63 bits (computed lazily: 0 unknown, 1 yes, 2 no). */
        val keyFits = ByteArray(prog.op.size)

        fun push(t: Int, x: Int, y: Int, z: Int) {
            if (sp + 4 > stack.size) {
                if (stack.size >= MAX_STACK_INTS) throw Budget()
                stack = stack.copyOf(minOf(stack.size * 2, MAX_STACK_INTS))
            }
            stack[sp] = t; stack[sp + 1] = x; stack[sp + 2] = y; stack[sp + 3] = z
            sp += 4
        }

        fun setCap(slot: Int, v: Int) { push(E_CAP, slot, caps[slot], 0); caps[slot] = v }
        fun setReg(r: Int, v: Int) { push(E_REG, r, regs[r], 0); regs[r] = v }

        fun isWord(i: Int): Boolean {
            if (i < 0 || i >= n) return false
            val ch = s[i]
            return (ch in 'a'..'z') || (ch in 'A'..'Z') || (ch in '0'..'9') || ch == '_'
        }

        fun bits(x: Long): Int { var v = x; var b = 0; while (v > 0) { b++; v = v shr 1 }; return b }

        private fun cappedCount(l: Loop, c: Int): Int = if (c < l.min) c else if (l.max == INF) l.min else c

        private fun countBits(l: Loop): Int = if (l.max == INF) bits(l.min.toLong()) else bits(minOf(l.max.toLong(), l.min.toLong() + n + 1))

        /** The packed failure key of the state at `pc`, or -1 when it does not fit 63 bits. */
        fun key(pc: Int, pos: Int): Long {
            if (keyFits[pc].toInt() == 0) {
                var total = pcBits + posBits
                for (l in prog.enclosing[pc]) { val lp = prog.loops[l]; total += countBits(lp) + (if (lp.needsStart) posBits + 1 else 0) }
                total += prog.liveSlots[pc].size * (posBits + 1)
                keyFits[pc] = if (total <= 63) 1 else 2
            }
            if (keyFits[pc].toInt() == 2) return -1
            // The fields' layout depends on pc, so pc goes in the low bits: keys of different
            // instructions always differ there, and one instruction's layout is fixed (no collision).
            var k = pos.toLong()
            for (l in prog.enclosing[pc]) {
                val lp = prog.loops[l]
                k = (k shl countBits(lp)) or cappedCount(lp, regs[2 * l]).toLong()
                if (lp.needsStart) k = (k shl (posBits + 1)) or (regs[2 * l + 1] + 1).toLong()
            }
            for (slot in prog.liveSlots[pc]) k = (k shl (posBits + 1)) or (caps[slot] + 1).toLong()
            return (k shl pcBits) or pc.toLong()
        }

        /** Enter a branch point: false when its state is known to fail; else push the memo mark. */
        fun branchPoint(pc: Int, pos: Int): Boolean {
            val k = key(pc, pos)
            if (k < 0) return true
            if (memo.contains(k)) return false
            push(E_MARK, (k ushr 32).toInt(), k.toInt(), 0)
            return true
        }

        fun run(): Boolean? = try { search() } catch (e: Budget) { null }

        /** Count `units` of work done inside one step (resets, compares, cleanup) against the budget. */
        private fun charge(units: Int) {
            steps += units
            if (steps > maxSteps) throw Budget()
        }

        private fun search(): Boolean {
            for (start in 0..n) {
                sp = 0
                barriers.clear()
                charge(caps.size)
                for (i in caps.indices) caps[i] = -1
                if (exec(0, start)) return true
            }
            return false
        }

        /** Run from (pc, pos); true on MATCH; false when every path failed. */
        private fun exec(pc0: Int, pos0: Int): Boolean {
            var pc = pc0
            var pos = pos0
            val op = prog.op
            while (true) {
                if (++steps > maxSteps) throw Budget()
                var ok = true
                val bk = prog.back[pc]
                when (op[pc]) {
                    CHAR -> {
                        val ch = prog.a[pc]
                        if (bk) { if (pos > 0 && s[pos - 1].code == ch) { pos--; pc++ } else ok = false }
                        else { if (pos < n && s[pos].code == ch) { pos++; pc++ } else ok = false }
                    }
                    CHAR_I -> {
                        val ch = prog.a[pc]
                        if (bk) { if (pos > 0 && canonicalize(s[pos - 1].code) == ch) { pos--; pc++ } else ok = false }
                        else { if (pos < n && canonicalize(s[pos].code) == ch) { pos++; pc++ } else ok = false }
                    }
                    CLASS -> {
                        val set = prog.classes[prog.a[pc]]
                        val f = prog.b[pc]
                        val at = if (bk) pos - 1 else pos
                        if (at in 0 until n && classMatch(set, f, s[at].code)) { if (bk) pos-- else pos++; pc++ } else ok = false
                    }
                    BOL -> if (pos == 0 || (prog.a[pc] == 1 && isLineTerminator(s[pos - 1].code))) pc++ else ok = false
                    EOL -> if (pos == n || (prog.a[pc] == 1 && isLineTerminator(s[pos].code))) pc++ else ok = false
                    WORDB -> if (isWord(pos - 1) != isWord(pos)) pc++ else ok = false
                    NWORDB -> if (isWord(pos - 1) == isWord(pos)) pc++ else ok = false
                    SPLIT -> {
                        if (!branchPoint(pc, pos)) ok = false
                        else { push(E_BRANCH, prog.b[pc], pos, 0); pc = prog.a[pc] }
                    }
                    JMP -> pc = prog.a[pc]
                    SAVE -> { setCap(prog.a[pc], pos); pc++ }
                    BACKREF -> {
                        // With duplicate names at most one of the groups has participated.
                        var st = -1
                        var en = -1
                        for (g in prog.refs[prog.a[pc]]) if (caps[2 * g] >= 0 && caps[2 * g + 1] >= 0) { st = caps[2 * g]; en = caps[2 * g + 1]; break }
                        if (st < 0 || en < 0) pc++
                        else {
                            val len = en - st
                            charge(len)
                            val icase = prog.b[pc] == 1
                            if (bk) {
                                if (pos - len >= 0 && sameText(pos - len, st, len, icase)) { pos -= len; pc++ } else ok = false
                            } else {
                                if (pos + len <= n && sameText(pos, st, len, icase)) { pos += len; pc++ } else ok = false
                            }
                        }
                    }
                    LOOP_INIT -> { val l = prog.a[pc]; setReg(2 * l, 0); setReg(2 * l + 1, -1); pc++ }
                    LOOP_TEST -> {
                        val l = prog.a[pc]
                        val lp = prog.loops[l]
                        val count = regs[2 * l]
                        if (lp.max != INF && count >= lp.max) pc = prog.c[pc]
                        else if (count < lp.min) { enterBody(l, lp, pos); pc = prog.b[pc] }
                        else if (!branchPoint(pc, pos)) ok = false
                        else if (lp.greedy) { push(E_BRANCH, prog.c[pc], pos, 0); enterBody(l, lp, pos); pc = prog.b[pc] }
                        else { push(E_BRANCH, -(pc + 1), pos, 0); pc = prog.c[pc] }
                    }
                    LOOP_END -> {
                        val l = prog.a[pc]
                        val lp = prog.loops[l]
                        val count = regs[2 * l]
                        if (count >= lp.min && pos == regs[2 * l + 1]) ok = false
                        else { setReg(2 * l, count + 1); pc = prog.b[pc] }
                    }
                    LOOK -> {
                        push(E_BARRIER, prog.a[pc], prog.c[pc], pos)
                        barriers.add(sp - 4)
                        pc = prog.b[pc]
                    }
                    LOOK_MATCH -> {
                        val at = barriers.removeLast()
                        val kind = stack[at + 1]
                        val next = stack[at + 2]
                        val savedPos = stack[at + 3]
                        // Cleanup touches every entry the sub-run pushed.
                        charge((sp - at) / 4)
                        if (kind and 1 == 0) {
                            // Positive: keep the state, drop the sub-run's backtrack points (atomic).
                            var w = at
                            var r = at + 4
                            while (r < sp) {
                                if (stack[r] == E_CAP || stack[r] == E_REG) {
                                    for (k in 0 until 4) stack[w + k] = stack[r + k]
                                    w += 4
                                }
                                r += 4
                            }
                            sp = w
                            pos = savedPos
                            pc = next
                        } else {
                            // Negative: the body matched, so this path fails; undo the sub-run's state.
                            while (sp > at + 4) unwindOne()
                            sp = at
                            ok = false
                        }
                    }
                    MATCH -> return true
                }
                if (ok) continue
                // Backtrack.
                while (true) {
                    if (sp == 0) return false
                    sp -= 4
                    val t = stack[sp]
                    when (t) {
                        E_BRANCH -> {
                            val target = stack[sp + 1]
                            pos = stack[sp + 2]
                            if (target < 0) {
                                // A lazy loop's deferred iteration.
                                val testPc = -target - 1
                                val l = prog.a[testPc]
                                enterBody(l, prog.loops[l], pos)
                                pc = prog.b[testPc]
                            } else pc = target
                            break
                        }
                        E_CAP -> caps[stack[sp + 1]] = stack[sp + 2]
                        E_REG -> regs[stack[sp + 1]] = stack[sp + 2]
                        E_MARK -> {
                            // Each new memo entry costs one step, so memo growth is bounded by the step budget.
                            if (memo.add((stack[sp + 1].toLong() shl 32) or (stack[sp + 2].toLong() and 0xFFFFFFFFL)) && ++steps > maxSteps) throw Budget()
                        }
                        E_BARRIER -> {
                            barriers.removeLast()
                            if (stack[sp + 1] and 1 == 1) {
                                // Negative lookaround whose body failed: continue after it.
                                pos = stack[sp + 3]
                                pc = stack[sp + 2]
                                break
                            }
                        }
                    }
                }
            }
        }

        private fun unwindOne() {
            sp -= 4
            when (stack[sp]) {
                E_CAP -> caps[stack[sp + 1]] = stack[sp + 2]
                E_REG -> regs[stack[sp + 1]] = stack[sp + 2]
                E_BARRIER -> barriers.removeLast()
                else -> {}
            }
        }

        /** A class test: flag bit 0 is ignoreCase (ES CharSetMatcher folding), bit 1 negates after folding. */
        private fun classMatch(set: IntArray, f: Int, c: Int): Boolean {
            if (f and 1 == 0) return Sets.contains(set, c)
            return containsCanon(set, c) != (f and 2 != 0)
        }

        /** BackreferenceMatcher: `s[at, at + len)` equals `s[st, st + len)`, by Canonicalize under ignoreCase. */
        private fun sameText(at: Int, st: Int, len: Int, icase: Boolean): Boolean {
            if (!icase) return s.regionMatches(at, s, st, len)
            for (k in 0 until len) {
                val x = s[at + k].code
                val y = s[st + k].code
                if (x != y && canonicalize(x) != canonicalize(y)) return false
            }
            return true
        }

        /** ES RepeatMatcher: record the iteration start and clear the loop's captures. */
        private fun enterBody(l: Int, lp: Loop, pos: Int) {
            setReg(2 * l + 1, pos)
            charge(lp.groupCount)
            for (g in lp.firstGroup until lp.firstGroup + lp.groupCount) {
                if (caps[2 * g] != -1) setCap(2 * g, -1)
                if (caps[2 * g + 1] != -1) setCap(2 * g + 1, -1)
            }
        }
    }

    /** Open-addressed set of failed state keys, grown lazily, at most [MAX_MEMO_ENTRIES]. */
    private class FailureMemo {
        private var table = LongArray(0)
        private var size = 0

        private fun slot(k: Long, cap: Int): Int {
            var h = k * -0x61c8864680b583ebL
            h = h xor (h ushr 29)
            return (h.toInt() and Int.MAX_VALUE) and (cap - 1)
        }

        fun contains(k: Long): Boolean {
            val t = table
            if (t.isEmpty()) return false
            var i = slot(k, t.size)
            while (true) {
                val v = t[i]
                if (v == 0L) return false
                if (v == k + 1) return true
                i = (i + 1) and (t.size - 1)
            }
        }

        /** Adds `k`; true when it was a new entry. */
        fun add(k: Long): Boolean {
            if (size >= MAX_MEMO_ENTRIES) return false
            if (table.isEmpty() || (size + 1) * 4 > table.size * 3) grow()
            var i = slot(k, table.size)
            while (true) {
                val v = table[i]
                if (v == 0L) { table[i] = k + 1; size++; return true }
                if (v == k + 1) return false
                i = (i + 1) and (table.size - 1)
            }
        }

        private fun grow() {
            val old = table
            val cap = if (old.isEmpty()) 1024 else old.size * 2
            table = LongArray(cap)
            size = 0
            for (v in old) if (v != 0L) add(v - 1)
        }
    }
}
