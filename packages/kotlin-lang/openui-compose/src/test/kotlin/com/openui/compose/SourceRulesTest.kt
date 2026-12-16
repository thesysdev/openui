package com.openui.compose

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Source rules: only lang/ names the parser's runtime types (elsewhere com.openui.lang is named only
 * for the public value model apps also import, and the internal-API marker); public declarations live only in api/
 * and lang/; the runtime never names a component of a library (it ships none: they live in
 * component libraries).
 */
class SourceRulesTest {
    private val root = generateSequence(File("src/main/kotlin/com/openui/compose").absoluteFile) { null }.first()
    private fun sources(): List<File> = root.walkTopDown().filter { it.extension == "kt" }.toList()
    private fun rel(f: File) = f.relativeTo(root).path
    private fun code(f: File) = f.readLines().map { it.substringBefore("//") }

    @Test
    fun onlyLangNamesTheParser() {
        val shared = setOf("OpenUIValue", "OpenUIObject", "OpenUIArray", "OpenUIElement", "OpenUIError", "OpenUIErrorSource",
            "OpenUIErrorCode", "OpenUIErrorSeverity", "OpenUIException", "OpenUIActionPlanValue", "OpenUIFunctionImpl", "OpenUIInternalApi")
        val named = Regex("com\\.openui\\.lang\\.(\\w+)")
        val offenders = sources().filter { !rel(it).startsWith("lang/") }.flatMap { f ->
            code(f).flatMap { l -> named.findAll(l).map { it.groupValues[1] }.filter { it !in shared }.map { "${rel(f)}: com.openui.lang.$it" } }
        }
        assertEquals(emptyList(), offenders)
    }

    @Test
    fun publicDeclarationsOnlyInTheApiDirectories() {
        val decl = Regex("^\\s*((public|protected|open|abstract|sealed|data|enum|inline|value|annotation|override|suspend|operator|const|fun)\\s+)*(class|interface|object|fun|val|var|typealias)\\b")
        val offenders = sources().filter { f -> listOf("api/", "lang/").none { rel(f).startsWith(it) } }.flatMap { f ->
            code(f).filter { l -> l.trimStart().startsWith("public ") && decl.containsMatchIn(l) }.map { "${rel(f)}: ${it.trim()}" }
        }
        assertEquals(emptyList(), offenders)
    }

    @Test
    fun theRuntimeNamesNoLibraryComponent() {
        val names = basicComponents.map { it.name }
        val literal = Regex("\"(${names.joinToString("|")})\"")
        val offenders = sources().flatMap { f ->
            code(f).filter { literal.containsMatchIn(it) }.map { "${rel(f)}: ${it.trim()}" }
        }
        assertEquals(emptyList(), offenders)
    }
}
