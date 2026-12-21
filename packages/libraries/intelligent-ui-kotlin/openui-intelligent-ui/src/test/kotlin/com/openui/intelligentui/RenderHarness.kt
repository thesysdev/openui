package com.openui.intelligentui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.SemanticsPropertyKey
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.unit.Density
import com.openui.compose.OpenUIActionEvent
import com.openui.lang.OpenUIError
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIToolProvider
import com.openui.compose.OpenUIView

/**
 * Render tests: a program composed, measured and drawn by the runtime's public `OpenUIView` with
 * this library, on the JVM with Robolectric through [RenderScene].
 */
internal object Render {
    /** An example program of fixtures/Examples (upstream's gallery), by file name without `.oui`. */
    fun example(name: String): String = Render::class.java.getResource("/fixtures/Examples/$name.oui")!!.readText()
}

/** A UriHandler that opens nothing and records what it was asked to open: links never reach a real browser. */
internal class RecordingUriHandler : UriHandler {
    val opened = ArrayList<String>()

    /** As a device with nothing that opens the URL (no browser): the platform's handler throws. */
    var nothingOpens = false
    override fun openUri(uri: String) {
        opened.add(uri)
        if (nothingOpens) throw IllegalArgumentException("Can't open $uri.")
    }
}

/** One message on a screen [width] x [height] dp: what it drew, and the actions and errors it reported. */
internal class Screen(width: Int = 390, height: Int = 2000, private val density: Float = 2f, library: OpenUILibrary = OpenUILibrary.IntelligentUI, tools: OpenUIToolProvider? = null, touch: Boolean = false) : AutoCloseable {
    val actions = ArrayList<OpenUIActionEvent>()
    val errors = ArrayList<List<OpenUIError>>()
    val links = RecordingUriHandler()
    private var source by mutableStateOf("")
    private var streaming by mutableStateOf(false)

    /** The theme's mode around the view: null draws without an [IntelligentUITheme] (the root brings the system's). */
    var dark: Boolean? by mutableStateOf(null)

    val scene = RenderScene((width * density).toInt(), (height * density).toInt(), Density(density), touch = touch) {
        CompositionLocalProvider(LocalUriHandler provides links) {
            val mode = dark
            val view = @Composable { OpenUIView(source, streaming, library, tools = tools, onAction = { actions.add(it) }, onError = { errors.add(it) }) }
            if (mode == null) view() else IntelligentUITheme(darkTheme = mode) { view() }
        }
    }
    private var time = 0L

    fun frames(n: Int = 3) = repeat(n) { time += 16_000_000; scene.render(time) }

    /** Shows the whole [program] as a finished message. */
    fun show(program: String): Screen {
        source = program
        streaming = false
        frames()
        return this
    }

    /** Streams [program] [step] characters at a time, a frame after each chunk, then finishes. */
    fun stream(program: String, step: Int = 40): Screen {
        streaming = true
        var end = 0
        while (end < program.length) {
            end = minOf(program.length, end + step)
            source = program.substring(0, end)
            frames(1)
        }
        streaming = false
        frames()
        return this
    }

    /** The errors of the last report (the runtime reports the current list each time it changes). */
    val lastErrors: List<OpenUIError> get() = errors.lastOrNull() ?: emptyList()

    // ---- Semantics ----

    fun nodes(merged: Boolean = false): List<SemanticsNode> =
        scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = merged, skipDeactivatedNodes = true) }

    fun text(n: SemanticsNode): String = n.config.getOrNull(SemanticsProperties.Text)?.joinToString(" ") { it.text } ?: ""
    fun description(n: SemanticsNode): String = n.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString(" ") ?: ""
    fun label(n: SemanticsNode): String = (description(n) + " " + text(n)).trim()
    fun <T> prop(n: SemanticsNode, key: SemanticsPropertyKey<T>): T? = n.config.getOrNull(key)

    /** Every text on the screen, in order. */
    fun texts(): List<String> = nodes().map { text(it) }.filter { it.isNotEmpty() }

    fun withText(t: String, merged: Boolean = false): List<SemanticsNode> = nodes(merged).filter { text(it).contains(t) }

    /** Presses the clickable view labelled [label] (its text or content description). */
    fun click(label: String) {
        val n = nodes(true).firstOrNull { (label(it) == label || description(it) == label || text(it) == label) && it.config.contains(SemanticsActions.OnClick) }
            ?: error("no clickable '$label' in ${nodes(true).map { label(it) }.filter { it.isNotEmpty() }}")
        n.config[SemanticsActions.OnClick].action?.invoke()
        frames()
    }

    /** Types [value] into the text field [n]. */
    fun setText(n: SemanticsNode, value: String) {
        (n.config.getOrNull(SemanticsActions.SetText) ?: error("node ${label(n)} has no SetText")).action?.invoke(AnnotatedString(value))
        frames()
    }

    /** The text fields on the screen, in order. */
    fun textFields(): List<SemanticsNode> = nodes().filter { it.config.contains(SemanticsActions.SetText) }

    // ---- Pointer (positions in dp) ----

    fun drag(from: Offset, to: Offset, steps: Int = 10) {
        val a = from * density
        val b = to * density
        scene.sendPointerEvent(PointerEventType.Press, a)
        frames(1)
        for (i in 1..steps) {
            scene.sendPointerEvent(PointerEventType.Move, Offset(a.x + (b.x - a.x) * i / steps, a.y + (b.y - a.y) * i / steps))
            frames(1)
        }
        scene.sendPointerEvent(PointerEventType.Release, b)
        frames()
    }

    fun tap(at: Offset) = drag(at, at, steps = 1)

    override fun close() = scene.close()
}

/** Runs [block] on a fresh [Screen]. */
internal inline fun <T> screen(width: Int = 390, height: Int = 2000, block: Screen.() -> T): T {
    return Screen(width, height).use { it.block() }
}
