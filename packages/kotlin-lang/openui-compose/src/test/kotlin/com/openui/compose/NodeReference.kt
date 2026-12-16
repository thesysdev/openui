package com.openui.compose

import java.io.File
import java.nio.file.Files
import java.util.concurrent.TimeUnit

/**
 * Runs a reference script of the test resources in Node and returns what it writes, for tests that
 * compare with the JavaScript packages of this repository. [packages] are the system properties
 * (set by the Gradle build, see openui-compose/build.gradle.kts) naming each package folder the script
 * needs. The test is skipped, not failed, when Node is missing or a package is not installed and built.
 */
internal object NodeReference {
    fun run(script: String, vararg packages: String): String {
        val dirs = packages.map { property ->
            val dir = File(System.getProperty(property).orEmpty())
            assumeTrue(dir.path.isNotEmpty() && File(dir, "node_modules").isDirectory && File(dir, "dist").isDirectory,
                "${dir.path.ifEmpty { property }} is not installed and built (pnpm install, then pnpm build in that package, or -P$property=<dir>)")
            dir.absolutePath
        }
        assumeTrue(runCatching { ProcessBuilder("node", "--version").start().waitFor() == 0 }.getOrDefault(false), "node is not installed")
        val source = File(checkNotNull(javaClass.getResource(script)) { "missing resource $script" }.toURI())
        val tmp = Files.createTempDirectory("openui-reference").toFile()
        try {
            val out = File(tmp, "out.json")
            val p = ProcessBuilder(listOf("node", source.path) + dirs + out.path)
                .redirectOutput(ProcessBuilder.Redirect.INHERIT).redirectError(ProcessBuilder.Redirect.INHERIT).start()
            check(p.waitFor(300, TimeUnit.SECONDS) && p.exitValue() == 0) { "node $script failed" }
            return out.readText()
        } finally {
            tmp.deleteRecursively()
        }
    }
}

private fun assumeTrue(condition: Boolean, message: String) = org.junit.Assume.assumeTrue(message, condition)
