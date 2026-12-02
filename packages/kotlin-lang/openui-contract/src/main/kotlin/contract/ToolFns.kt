// The scenarios' tool bodies (`returns: {fnSource}`), ported by hand from their JavaScript (PORTING.md section 1).
package contract

import dev.openui.compose.OpenUIArray
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIValue
import java.io.File
import java.nio.file.Files
import java.util.concurrent.TimeUnit

object ToolFns {
    private fun a(args: OpenUIValue, vararg path: String): OpenUIValue? {
        var v: OpenUIValue? = args
        for (p in path) v = (v as? OpenUIObject)?.get(p)
        return v
    }
    /** `${x}` in a template literal. */
    private fun t(v: OpenUIValue?): String = if (v == null) "undefined" else v.toJsString()
    private fun n(i: Int): OpenUIValue = OpenUIValue.of(i.toDouble())

    fun run(src: String, args: OpenUIValue, call: Int): OpenUIValue = when (src) {
        "(a, call) => ({ t: call })" -> jo("t" to n(call))
        "(a) => ({ saved: a.n })" -> a(args, "n")?.let { jo("saved" to it) } ?: jo()
        "(a) => ({ rows: [{ label: `\${a.from}-1` }, { label: `\${a.from}-2` }] })" ->
            jo("rows" to OpenUIArray(listOf(jo("label" to j("${t(a(args, "from"))}-1")), jo("label" to j("${t(a(args, "from"))}-2")))))
        "(a) => ({ t: `\${a.city}:20` })" -> jo("t" to j("${t(a(args, "city"))}:20"))
        "(a) => ({ v: a.offset })" -> a(args, "offset")?.let { jo("v" to it) } ?: jo()
        "(a) => ({ v: `for \${a.n}` })" -> jo("v" to j("for ${t(a(args, "n"))}"))
        "(a) => ({ n: a.uid === \"u7\" ? 3 : 0 })" -> jo("n" to n(if (a(args, "uid")?.stringOrNull() == "u7") 3 else 0))
        "(a, call) => ({ call })" -> jo("call" to n(call))
        "(a, call) => ({ v: `call \${call}` })" -> jo("v" to j("call $call"))
        "(a, call) => ({ n: call })" -> jo("n" to n(call))
        "(a) => ({ v: `n\${a.n}` })" -> jo("v" to j("n${t(a(args, "n"))}"))
        "(a, c) => ({ v: `c\${c}` })" -> jo("v" to j("c$call"))
        "(a) => ({ n: a.filter.status === \"open\" ? 3 : 7, page: a.page })" ->
            OpenUIObject(listOfNotNull("n" to n(if (a(args, "filter", "status")?.stringOrNull() == "open") 3 else 7), a(args, "page")?.let { "page" to it }))
        "(a, c) => ({ v: `k\${a.k}c\${c}` })" -> jo("v" to j("k${t(a(args, "k"))}c$call"))
        else -> error("no port of tool body: $src")
    }
}

/** lang-core's prompt of a spec, built in Node through a built react-lang 1.2 (-Dopenui.reactLang / OPENUI_REACT_LANG). */
object Prompt {
    private val reactLang: File? by lazy {
        (System.getProperty("openui.reactLang")?.takeIf { it.isNotEmpty() } ?: System.getenv("OPENUI_REACT_LANG"))
            ?.let(::File)?.takeIf { File(it, "dist").isDirectory && File(it, "node_modules").isDirectory }
    }

    fun of(specJson: String): String? {
        val dir = reactLang ?: return null
        val tmp = Files.createTempDirectory("openui-contract").toFile()
        try {
            val spec = File(tmp, "spec.json").apply { writeText(specJson) }
            val script = File(tmp, "prompt.cjs").apply {
                writeText(
                    """
                    const r = require("node:module").createRequire(require("node:path").join(process.argv[2], "package.json"));
                    const { generateSystemPrompt } = r("@openuidev/react-lang");
                    const spec = JSON.parse(require("node:fs").readFileSync(process.argv[3], "utf8"));
                    process.stdout.write(generateSystemPrompt({ library: spec, promptOptions: { tools: spec.tools } }));
                    """.trimIndent()
                )
            }
            val out = File(tmp, "out.txt")
            val p = ProcessBuilder("node", script.path, dir.absolutePath, spec.path).redirectOutput(out).redirectErrorStream(false).start()
            if (!p.waitFor(60, TimeUnit.SECONDS) || p.exitValue() != 0) return null
            return out.readText()
        } finally {
            tmp.deleteRecursively()
        }
    }
}
