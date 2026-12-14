package com.openui.ksp

import com.google.devtools.ksp.impl.KotlinSymbolProcessing
import com.google.devtools.ksp.processing.KSPJvmConfig
import com.google.devtools.ksp.processing.KSPLogger
import com.google.devtools.ksp.symbol.FileLocation
import com.google.devtools.ksp.symbol.KSNode
import java.io.File
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The processor run by KSP2 in process (the engine the Gradle plugin runs) on small sources: every
 * accepted default form reaches the generated code, every rejected form is one error at its
 * parameter's line with the constants message, and nothing is generated for a rejected component.
 */
class ProcessorTest {
    internal class Run(val errors: List<Pair<Int, String>>, val generated: Map<String, String>, val warnings: List<String> = emptyList())

    internal fun process(source: String, options: Map<String, String> = emptyMap()): Run = process(mapOf("src/t/Input.kt" to source), options)

    /** [process] over several files, by path under the project ([sources] keys, `src/main/kotlin/A.kt`). */
    internal fun process(sources: Map<String, String>, options: Map<String, String>): Run {
        val root = Files.createTempDirectory("openui-ksp-test").toFile()
        try {
            for ((path, text) in sources) File(root, path).apply { parentFile.mkdirs() }.writeText(text.trimIndent())
            val out = File(root, "out")
            val errors = ArrayList<Pair<Int, String>>()
            val warnings = ArrayList<String>()
            val logger = object : KSPLogger {
                override fun error(message: String, symbol: KSNode?) { errors.add(((symbol?.location as? FileLocation)?.lineNumber ?: -1) to message) }
                override fun exception(e: Throwable) { errors.add(-1 to "exception: $e") }
                override fun info(message: String, symbol: KSNode?) {}
                override fun logging(message: String, symbol: KSNode?) {}
                override fun warn(message: String, symbol: KSNode?) { warnings.add(message) }
            }
            val libraries = System.getProperty("java.class.path").split(File.pathSeparator).map(::File).filter { it.exists() }
            val config = KSPJvmConfig.Builder().apply {
                moduleName = "t"
                sourceRoots = listOf(File(root, "src"))
                javaSourceRoots = emptyList()
                commonSourceRoots = emptyList()
                this.libraries = libraries
                jdkHome = File(System.getProperty("java.home"))
                jvmTarget = "17"
                processorOptions = options
                languageVersion = "2.2"
                apiVersion = "2.2"
                projectBaseDir = root
                outputBaseDir = out
                cachesDir = File(out, "caches")
                classOutputDir = File(out, "classes")
                kotlinOutputDir = File(out, "kotlin")
                javaOutputDir = File(out, "java")
                resourceOutputDir = File(out, "resources")
            }.build()
            KotlinSymbolProcessing(config, listOf(OpenUIProcessorProvider()), logger).execute()
            val generated = (File(out, "kotlin").walk() + File(out, "resources").walk()).filter { it.isFile }.associate { it.name to it.readText() }
            return Run(errors, generated, warnings)
        } finally {
            root.deleteRecursively()
        }
    }

    private val header = """
        package t

        import androidx.compose.runtime.Composable
        import androidx.compose.ui.Modifier
        import com.openui.annotations.OpenUIComponent
        import com.openui.compose.OpenUIRules
        import t.Tone.Loud

        enum class Tone { Quiet, Loud }
        const val MAX = 7.0
        val computed = 3.0
        fun computeMax(): Double = 7.0
    """

    @Test
    fun everyAcceptedFormReachesTheGeneratedComponent() {
        val q = "\"\"\""
        val run = process(header + """
            /** All accepted forms. */
            @OpenUIComponent
            @Composable
            fun Accepted(
                a: Double = 5.0,
                b: Double = -2.5,
                c: Int = 1_000,
                d: Long = 3L,
                e: Float = 2.5f,
                f: Int = 0x1F,
                g: Double = 1e3,
                h: String = "plain",
                i: String = "esc \"q\" \t A \${'$'}",
                j: String = ${q}raw \n text$q,
                k: Boolean = true,
                l: Boolean = false,
                m: String? = null,
                n: Tone = Tone.Quiet,
                o: Tone = Loud,
                p: Tone = t.Tone.Loud,
                r: OpenUIRules? = null,
                s: List<String> = emptyList(),
                u: List<Double>? = listOf(1.0, 2.5),
                v: List<Tone> = listOf(Tone.Quiet, Loud),
                w: List<Long>? = null,
                x: Map<String, Int> = emptyMap(),
                y: Map<String, Boolean>? = mapOf(),
                modifier: Modifier = Modifier,
            ) {}
        """)
        assertEquals(emptyList(), run.errors)
        val code = run.generated.getValue("AcceptedOpenUIComponent.kt")
        fun num(n: String, d: String) = "OpenUIProp.of(\"$n\", OpenUIPropType.Number, required = true, default = OpenUIValue.of($d))"
        for (decl in listOf(
            num("a", "5.0"), num("b", "-2.5"), num("c", "1000.0"), num("d", "3.0"), num("e", "2.5"), num("f", "31.0"), num("g", "1000.0"),
            "OpenUIProp.of(\"h\", OpenUIPropType.Text, required = true, default = OpenUIValue.of(\"plain\"))",
            "OpenUIProp.of(\"i\", OpenUIPropType.Text, required = true, default = OpenUIValue.of(\"esc \\\"q\\\" \\t A \\\$\"))",
            "OpenUIProp.of(\"j\", OpenUIPropType.Text, required = true, default = OpenUIValue.of(\"raw \\\\n text\"))",
            "OpenUIProp.of(\"k\", OpenUIPropType.Bool, required = true, default = OpenUIValue.of(true))",
            "OpenUIProp.of(\"l\", OpenUIPropType.Bool, required = true, default = OpenUIValue.of(false))",
            "OpenUIProp.of(\"m\", OpenUIPropType.Text)",
            "OpenUIProp.of(\"n\", OpenUIPropType.Choice(listOf(\"Quiet\", \"Loud\")), required = true, default = OpenUIValue.of(\"Quiet\"))",
            "OpenUIProp.of(\"o\", OpenUIPropType.Choice(listOf(\"Quiet\", \"Loud\")), required = true, default = OpenUIValue.of(\"Loud\"))",
            "OpenUIProp.of(\"p\", OpenUIPropType.Choice(listOf(\"Quiet\", \"Loud\")), required = true, default = OpenUIValue.of(\"Loud\"))",
            "OpenUIProp.of(\"r\", OpenUIRules.type)",
            // Lists of scalars: `emptyList()` / `listOf(<constants>)`, the schema default iOS writes for `[]` / `[1, 2.5]`.
            "OpenUIProp.of(\"s\", OpenUIPropType.ArrayOf(OpenUIPropType.Text), required = true, default = OpenUIArray(listOf()))",
            "OpenUIProp.of(\"u\", OpenUIPropType.ArrayOf(OpenUIPropType.Number), default = OpenUIArray(listOf(OpenUIValue.of(1.0), OpenUIValue.of(2.5))))",
            "OpenUIProp.of(\"v\", OpenUIPropType.ArrayOf(OpenUIPropType.Choice(listOf(\"Quiet\", \"Loud\"))), required = true, default = OpenUIArray(listOf(OpenUIValue.of(\"Quiet\"), OpenUIValue.of(\"Loud\"))))",
            "OpenUIProp.of(\"w\", OpenUIPropType.ArrayOf(OpenUIPropType.Number))",
            // Maps: `emptyMap()` / `mapOf()` (iOS `[:]`).
            "OpenUIProp.of(\"x\", OpenUIPropType.Record(OpenUIPropType.Number), required = true, default = OpenUIObject.Empty)",
            "OpenUIProp.of(\"y\", OpenUIPropType.Record(OpenUIPropType.Bool), default = OpenUIObject.Empty)",
        )) assertTrue(decl in code, "missing `$decl` in\n$code")
        // The runtime fallbacks are the same constants, as written (numbers) or re-encoded (strings, enums).
        for (read in listOf("?: -2.5\n", "?: 3L\n", "?: 0x1F\n", "?: t.Tone.Loud\n", "?: \"raw \\\\n text\"\n",
            "?: listOf<kotlin.String>()\n", "?: listOf<kotlin.Double>(1.0, 2.5)\n", "?: listOf<t.Tone>(t.Tone.Quiet, t.Tone.Loud)\n",
            "?: emptyMap<kotlin.String, kotlin.Int>()\n"))
            assertTrue(read in code, "missing `$read` in\n$code")
        // `modifier: Modifier` is the one parameter that is not a prop.
        assertTrue("\"modifier\"" !in code, code)
    }

    /** react `z.array(Item.ref).default([])`: a list of components or models takes `= emptyList()` (required, default `[]`, absent reads empty). */
    @Test
    fun aListOfComponentsOrModelsDefaultsToEmpty() {
        val items = header + """
            import com.openui.annotations.OpenUIModel

            /** An item. */
            @OpenUIComponent @Composable fun Item(label: String) {}

            /** A part. */
            @OpenUIModel data class Part(val label: String, val items: List<ItemComponent> = emptyList())
        """
        val run = process(items + """
            /** A holder. */
            @OpenUIComponent @Composable fun Holder(items: List<ItemComponent> = emptyList(), parts: List<Part> = emptyList()) {}
        """)
        assertEquals(emptyList(), run.errors)
        val holder = run.generated.getValue("HolderOpenUIComponent.kt")
        for (expected in listOf(
            "OpenUIProp.of(\"items\", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf(\"Item\"))), required = true, default = OpenUIArray(emptyList()))",
            "OpenUIProp.of(\"parts\", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf(\"Part\"))), required = true, default = OpenUIArray(emptyList()))",
            "val items = if (__openui_ctx.value(\"items\").isNull) emptyList() else ",
        )) assertTrue(expected in holder, "missing `$expected` in\n$holder")
        assertTrue("required = true, default = OpenUIArray(emptyList())" in run.generated.getValue("PartOpenUIModel.kt"))
        // Only empty: a list of components has no other constant.
        val rejected = process(items + """
            /** Rejected. */
            @OpenUIComponent @Composable fun Full(parts: List<Part> = listOf(Part("a"))) {}
        """)
        assertTrue(rejected.errors.any { ", here `emptyList()`." in it.second && "`parts = listOf(Part(" in it.second }, rejected.errors.joinToString("\n"))
    }

    @Test
    fun theDescriptionIsTheSummaryParagraphAsOnIOS() {
        val run = process(header + """
            /**
             * First line
             * continues here.
             *
             * A second paragraph.
             * @param a the a
             *   continued.
             *
             *   Not part of a's text.
             */
            @OpenUIComponent @Composable fun Two(a: String) {}

            /**
             * Summary.
             * - a list item
             */
            @OpenUIComponent @Composable fun Listed(a: String) {}
        """)
        assertEquals(emptyList(), run.errors)
        assertTrue("description = \"First line continues here.\"," in run.generated.getValue("TwoComponent.kt"))
        assertTrue("OpenUIProp.of(\"a\", OpenUIPropType.Text, required = true, description = \"the a continued.\")" in run.generated.getValue("TwoOpenUIComponent.kt"))
        assertTrue("description = \"Summary.\"," in run.generated.getValue("ListedComponent.kt"))
    }

    @Test
    fun everyRejectedFormIsAnErrorAtItsParameter() {
        val q = "\"\"\""
        val src = header + """
            /** Rejected forms, one per line. */
            @OpenUIComponent
            @Composable
            fun Rejected(
                a: Double = computeMax(),
                b: Double = MAX,
                c: Double = computed,
                d: Double = 1.0 + 2.0,
                e: String = "v${'$'}computed",
                f: String = "v${'$'}{computed}",
                g: String = ${q}raw ${'$'}computed$q,
                h: String = "a" + "b",
                i: Tone = Tone.valueOf("Loud"),
                j: Int = -c.toInt(),
                k: Boolean = !true,
                l: String = "x".uppercase(),
                m: List<String>? = listOf(MAX.toString()),
                n: OpenUIRules? = OpenUIRules(),
                o: Double = (5.0),
                p: Tone = LoudAlias,
                r: Map<String, Int> = mapOf("a" to 1),
            ) {}

            val LoudAlias = Tone.Loud
        """
        val run = process(src)
        val firstParamLine = header.trimIndent().lines().size + 5 // header + blank + KDoc + 2 annotations + `fun`
        val expected = listOf(
            "a" to "computeMax()", "b" to "MAX", "c" to "computed", "d" to "1.0+2.0", "e" to "\"v\$computed\"",
            "f" to "\"v\${computed}\"", "g" to "\"\"\"raw \$computed\"\"\"", "h" to "\"a\"+\"b\"", "i" to "Tone.valueOf(\"Loud\")",
            "j" to "-c.toInt()", "k" to "!true", "l" to "\"x\".uppercase()", "m" to "listOf(MAX.toString())", "n" to "OpenUIRules()",
            "o" to "(5.0)", "p" to "LoudAlias", "r" to "mapOf(\"a\"to1)",
        )
        assertEquals(expected.size, run.errors.size, run.errors.joinToString("\n"))
        for ((k, pair) in expected.withIndex()) {
            val (name, found) = pair
            val (line, message) = run.errors[k]
            assertEquals(firstParamLine + 1 + k, line, "line of `$name`: $message")
            assertTrue(message.startsWith("OpenUI: `$name = "), message)
            assertTrue("an OpenUI default is a constant" in message, message)
            assertTrue(message.endsWith("Otherwise use `= null` and apply the default in the body."), message)
            assertTrue(message.replace(" ", "").contains(found.replace(" ", "")), "`$found` in $message")
        }
        assertTrue(", here `5.0`." in run.errors[0].second, run.errors[0].second)
        assertTrue(", here `\"text\"`." in run.errors[4].second, run.errors[4].second)
        assertTrue(", here `Tone.Quiet`." in run.errors[8].second, run.errors[8].second)
        assertTrue(", here `emptyList()`." in run.errors[12].second, run.errors[12].second)
        assertTrue(", here `null`." in run.errors[13].second, run.errors[13].second)
        assertTrue(run.generated.keys.none { it.startsWith("RejectedOpenUIComponent") }, "no definition generated for a rejected component (its class is generated first)")
    }
}
