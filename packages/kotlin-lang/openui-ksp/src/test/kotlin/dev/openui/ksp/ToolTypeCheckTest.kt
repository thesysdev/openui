package dev.openui.ksp

import org.jetbrains.kotlin.cli.common.ExitCode
import org.jetbrains.kotlin.cli.jvm.K2JVMCompiler
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.PrintStream
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The generated `<Name>Tool` and `<Name>Action` values through the Kotlin compiler: the processor runs
 * on a small source (KSP2 in process), then the source and the generated files are compiled. A
 * handler returning the tool's result type compiles; one returning another type does not. Also the
 * value-less `rememberOpenUIField` overload: its value is an `OpenUIValue`, never another type; and
 * `OpenUIChild` has no public `key` (react-lang keys children by position).
 */
class ToolTypeCheckTest {
    private val declarations = """
        package c

        import dev.openui.annotations.OpenUIAction
        import dev.openui.annotations.OpenUITool
        import dev.openui.compose.OpenUILibrary
        import dev.openui.compose.openUIActions
        import dev.openui.compose.openUITools

        data class Flight(val code: String, val price: Double)

        /** Search flights. */
        @OpenUITool data class SearchFlights(val from: String) : OpenUITool.Returns<List<Flight>>

        /** Looks up a note, maybe none. */
        @OpenUITool internal data class FindNote(val id: String) : OpenUITool.Returns<String?>

        /** Logs out. */
        @OpenUITool data object LogOut : OpenUITool.Returns<Unit>

        /** Copies text. */
        @OpenUIAction data class Copy(val text: String)
    """

    /** Runs the processor on [declarations] plus [usage], then compiles everything; the exit code and the compiler's messages. */
    private fun compile(usage: String): Pair<ExitCode, String> {
        val run = ProcessorTest().process(declarations + "\n" + usage.trimIndent())
        assertEquals(emptyList(), run.errors)
        val root = Files.createTempDirectory("openui-ksp-compile").toFile()
        try {
            val src = File(root, "src").apply { mkdirs() }
            File(src, "Input.kt").writeText((declarations + "\n" + usage.trimIndent()).trimIndent())
            for ((name, text) in run.generated) if (name.endsWith(".kt")) File(src, name).writeText(text)
            val classpath = System.getProperty("java.class.path").split(File.pathSeparator).filter { File(it).exists() }
            val out = ByteArrayOutputStream()
            val code = K2JVMCompiler().exec(PrintStream(out), src.path, "-d", File(root, "classes").path,
                "-classpath", classpath.joinToString(File.pathSeparator), "-no-stdlib", "-no-reflect", "-jvm-target", "17",
                "-opt-in=dev.openui.compose.OpenUIInternalApi")
            return code to out.toString()
        } finally {
            root.deleteRecursively()
        }
    }

    @Test
    fun handlersOfTheDeclaredResultTypeCompile() {
        val (code, messages) = compile("""
            val LibraryRoot = dev.openui.compose.OpenUIComponentDefinition("Root", props = emptyList()) {}
            val Library = OpenUILibrary(root = LibraryRoot, components = listOf(LibraryRoot), actions = listOf(CopyAction), tools = listOf(SearchFlightsTool, FindNoteTool, LogOutTool))
            val Tools = openUITools {
                on(SearchFlightsTool) { args -> listOf(Flight(args.from, 1.0)) }
                on(FindNoteTool) { null }
                on(LogOutTool) { }
            }
            val Actions = openUIActions { on(CopyAction) { println(it.text) } }
        """)
        assertEquals(ExitCode.OK, code, messages)
    }

    @Test
    fun aHandlerReturningAnotherTypeDoesNotCompile() {
        val (code, messages) = compile("""
            val Tools = openUITools {
                on(SearchFlightsTool) { args -> args.from }
            }
        """)
        assertEquals(ExitCode.COMPILATION_ERROR, code, messages)
        assertTrue("mismatch" in messages.lowercase() && "List<Flight>" in messages, messages)
    }

    @Test
    fun aHandlerTakingAnotherActionsParamsDoesNotCompile() {
        val (code, messages) = compile("""
            val Actions = openUIActions { on(CopyAction) { flight: Flight -> println(flight) } }
        """)
        assertEquals(ExitCode.COMPILATION_ERROR, code, messages)
    }

    @Test
    fun aValueLessFieldIsAnOpenUIValueField() {
        val (code, messages) = compile("""
            @androidx.compose.runtime.Composable
            fun Chips(name: String) {
                val field: dev.openui.compose.OpenUIField<dev.openui.compose.OpenUIValue> = dev.openui.compose.rememberOpenUIField(name, rules = null)
            }
        """)
        assertEquals(ExitCode.OK, code, messages)
    }

    @Test
    fun aValueLessFieldOfAnotherTypeDoesNotCompile() {
        // It compiled as a generic call and failed at run time with a ClassCastException.
        val (code, messages) = compile("""
            @androidx.compose.runtime.Composable
            fun Chips(name: String) {
                val field = dev.openui.compose.rememberOpenUIField<String?>(name, rules = null)
            }
        """)
        assertEquals(ExitCode.COMPILATION_ERROR, code, messages)
    }

    @Test
    fun aChildsKeyIsNotPublic() {
        val (code, messages) = compile("""
            fun keyOf(child: dev.openui.compose.OpenUIChild): Any = child.key
        """)
        assertEquals(ExitCode.COMPILATION_ERROR, code, messages)
        assertTrue("key" in messages, messages)
    }
}
