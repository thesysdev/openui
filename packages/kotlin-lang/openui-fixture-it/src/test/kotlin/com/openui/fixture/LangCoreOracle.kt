package com.openui.fixture

import com.openui.compose.OpenUIArray
import com.openui.compose.OpenUIObject
import com.openui.compose.OpenUIValue
import java.io.File
import java.nio.file.Files
import java.util.concurrent.TimeUnit

/** A spec and prompt captured from react-lang / lang-core (resources `<dir>/expected-spec.json`, `expected-prompt.txt`). */
internal class LangCoreOracle(private val dir: String) {
    fun resource(name: String): String =
        checkNotNull(javaClass.getResource("/$dir/$name")) { "missing resource $dir/$name" }.readText()

    val expectedSpec: OpenUIObject get() = OpenUIValue.fromJson(resource("expected-spec.json")) as OpenUIObject

    /** [v] as JSON text with every object's keys sorted: equal JSON values, key order aside. */
    fun canonical(v: OpenUIValue?): String = when (v) {
        null -> "absent"
        is OpenUIObject -> v.keys.sorted().joinToString(",", "{", "}") { k -> OpenUIValue.of(k).toJson() + ":" + canonical(v[k]) }
        is OpenUIArray -> v.items.joinToString(",", "[", "]") { canonical(it) }
        else -> v.toJson()
    }

    /**
     * lang-core's generateSystemPrompt of [specJson] with its tools, run in Node through react-lang.
     * By default this repository's packages/react-lang (after `pnpm install` and its build);
     * `-Popenui.reactLang=<dir>` or `OPENUI_REACT_LANG=<dir>` names another folder whose package.json
     * resolves `@openuidev/react-lang`. Skipped when react-lang is not installed and built, or Node is missing.
     */
    fun prompt(specJson: String): String {
        val reactLang = File(System.getProperty("openui.reactLang").orEmpty())
        val installed = File(reactLang, "node_modules/@openuidev/react-lang").isDirectory ||
            (File(reactLang, "node_modules").isDirectory && File(reactLang, "dist").isDirectory)
        assumeTrue(reactLang.path.isNotEmpty() && installed,
            "react-lang is not installed and built at ${reactLang.path} (pnpm install, pnpm --filter @openuidev/react-lang build, or -Popenui.reactLang=<dir>)")
        assumeTrue(runCatching { ProcessBuilder("node", "--version").start().waitFor() == 0 }.getOrDefault(false), "node is not installed")
        val tmp = Files.createTempDirectory("openui-fixture").toFile()
        try {
            val specFile = File(tmp, "spec.json").apply { writeText(specJson) }
            val script = File(tmp, "prompt.cjs").apply {
                writeText(
                    """
                    const { createRequire } = require("node:module");
                    const fs = require("node:fs");
                    const r = createRequire(require("node:path").join(process.argv[2], "package.json"));
                    const { generateSystemPrompt } = r("@openuidev/react-lang");
                    const spec = JSON.parse(fs.readFileSync(process.argv[3], "utf8"));
                    process.stdout.write(generateSystemPrompt({ library: spec, promptOptions: { tools: spec.tools } }));
                    """.trimIndent()
                )
            }
            val out = File(tmp, "prompt.txt")
            val p = ProcessBuilder("node", script.path, reactLang.absolutePath, specFile.path)
                .redirectOutput(out).redirectError(ProcessBuilder.Redirect.INHERIT).start()
            check(p.waitFor(60, TimeUnit.SECONDS) && p.exitValue() == 0) { "node failed" }
            return out.readText()
        } finally {
            tmp.deleteRecursively()
        }
    }
}

private fun assumeTrue(condition: Boolean, message: String) = org.junit.Assume.assumeTrue(message, condition)
