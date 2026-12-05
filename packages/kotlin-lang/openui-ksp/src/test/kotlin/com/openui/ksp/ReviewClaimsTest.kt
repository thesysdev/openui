package com.openui.ksp

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** Claims from a review of the processor, each reproduced here. */
class ReviewClaimsTest {
    private fun process(source: String) = ProcessorTest().process(source)

    @Test
    fun aTypealiasOfAParameterizedTypeReadsAsItsType() {
        val run = process("""
            package d

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            typealias Names = List<String>
            typealias Scores = Map<String, Double>

            @OpenUIComponent
            @Composable
            fun Tags(names: Names, scores: Scores? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val props = run.generated.entries.single { it.key.startsWith("TagsOpenUIComponent") }.value
        assertTrue("OpenUIProp.of(\"names\", OpenUIPropType.ArrayOf(OpenUIPropType.Text), required = true)" in props, props)
        assertTrue("OpenUIPropType.Record(OpenUIPropType.Number)" in props, props)
    }

    @Test
    fun anIdentifierNamedImportAfterTheHeaderIsNotAnImport() {
        val src = """
            package d

            import a.b.C
            import a.b.D as E

            class X { val import = 1; fun f(import: Int) = import }
        """.trimIndent()
        assertEquals(listOf("import a.b.C", "import a.b.D as E"), SourceDefaults.imports(src))
    }

    @Test
    fun fileAnnotationsBeforeThePackageDoNotEndTheImports() {
        val q = "$"
        val imports = listOf("import a.b.C", "import a.b.D as E", "import a.c.*")
        fun read(annotations: String) = SourceDefaults.imports(annotations + "\n\npackage d\n\n" + imports.joinToString("\n") + "\n\nclass X\n")
        for (annotations in listOf(
            // The common Compose header: `::class` inside the parentheses is not a declaration.
            "@file:OptIn(ExperimentalFoundationApi::class)",
            "@file:OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)",
            "@file:Suppress(\"FunctionName\", \"class fun val\", \"(\", \"$q{x}\")",
            "@file:JvmName(\"Widgets\")",
            "@file:kotlin.jvm.JvmMultifileClass",
            // Several, one per line, and one spanning lines with comments and nested parentheses.
            "@file:JvmName(\"Widgets\")\n@file:OptIn(A::class)\n@file:Suppress(\"x\")",
            "@file:OptIn(\n    A::class, // class fun\n    /* object ) */ B::class,\n    C::class\n)\n@file:Suppress(names = [\"x\", \"y\"])",
            "@file:[JvmName(\"W\") OptIn(A::class) Suppress(\"val\")]",
            "/** A file. */\n@file:OptIn(A::class)",
        )) assertEquals(imports, read(annotations), annotations)
    }
}
