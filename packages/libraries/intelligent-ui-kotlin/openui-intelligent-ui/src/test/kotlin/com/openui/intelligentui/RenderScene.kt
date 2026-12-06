package com.openui.intelligentui

import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.os.Looper
import android.os.SystemClock
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.BroadcastFrameClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Recomposer
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.nativeKeyCode
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsOwner
import androidx.compose.ui.unit.Density
import java.time.Duration
import kotlin.coroutines.ContinuationInterceptor
import kotlin.coroutines.CoroutineContext
import kotlin.coroutines.EmptyCoroutineContext
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.robolectric.Robolectric
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/**
 * A composition in a [ComponentActivity] under Robolectric, [width] x [height] pixels at [density]: the
 * tests compose, lay out, read semantics, send input and read pixels on the JVM, with no device. Built
 * as kotlin-lang's own TestScene is: the scene has its own Recomposer and frame clock, [render] sends
 * one frame at its time and runs the main looper (effects, layout), and the device's clock moves with
 * the frames, so a `delay` ends when its frame comes. [coroutineContext] adds to the composition's
 * context (a MotionDurationScale, say). The device has a keyboard and a mouse unless [touch] is set.
 *
 * The root callback ([ViewRootForTest.onViewCreatedCallback]) is static: tests that use a scene run
 * serially in their process (Gradle's default).
 */
internal class RenderScene(
    private val width: Int,
    private val height: Int,
    density: Density = Density(1f),
    coroutineContext: CoroutineContext = EmptyCoroutineContext,
    touch: Boolean = false,
    content: @Composable () -> Unit,
) : AutoCloseable {
    private val roots = ArrayList<ViewRootForTest>()
    private var time = 0L
    private val clock = BroadcastFrameClock()
    private val job = Job()
    private var failure: Throwable? = null
    // What composition, an effect or layout throws stops the Recomposer: keep it, and fail the next frame with it.
    private val context = Dispatchers.Main + clock + job + coroutineContext.minusKey(ContinuationInterceptor) +
        CoroutineExceptionHandler { _, thrown -> if (failure == null) failure = thrown }
    private val recomposer = Recomposer(context)
    private val activity: org.robolectric.android.controller.ActivityController<ComponentActivity>
    private val view: ComposeView
    private var pressedAt = 0L

    init {
        // A screen as large as the scene: nothing is clipped by the window.
        val dp = { px: Int -> maxOf(1, Math.round(px / density.density)) }
        RuntimeEnvironment.setQualifiers("w${dp(width)}dp-h${dp(height)}dp-${Math.round(density.density * 160)}dpi")
        // A device with a keyboard and a mouse: out of touch mode, where a press target takes no focus.
        android.app.Instrumentation().setInTouchMode(touch)
        activity = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        CoroutineScope(context).launch { recomposer.runRecomposeAndApplyChanges() }
        ViewRootForTest.onViewCreatedCallback = { root -> synchronized(created) { created.add(root) } }
        view = ComposeView(activity.get()).apply { setParentCompositionContext(recomposer) }
        activity.get().setContentView(FrameLayout(activity.get()).apply { addView(view, FrameLayout.LayoutParams(width, height)) })
        view.setContent { CompositionLocalProvider(LocalDensity provides density) { Box { content() } } }
        render(0)
    }

    /** Sends a frame at [nanoTime] and runs what it scheduled (recomposition, effects, layout). */
    fun render(nanoTime: Long = time + FRAME) {
        val elapsed = nanoTime - time
        time = nanoTime
        idle()
        if (elapsed > 0) shadowOf(Looper.getMainLooper()).idleFor(Duration.ofNanos(elapsed))
        clock.sendFrame(nanoTime)
        idle()
        // Layout, as Compose's own test rule does when it waits for idle (Android lays out when it draws).
        layout()
        idle()
        failure?.let { throw AssertionError("the scene failed: $it", it) }
    }

    /** The view at the scene's size, then Compose's own measure and layout of every root (popups too). */
    private fun layout() {
        val exactly = { px: Int -> View.MeasureSpec.makeMeasureSpec(px, View.MeasureSpec.EXACTLY) }
        // Forced: a view skips a measure with the specs it had last, and the first one can come before its content.
        view.forceLayout()
        view.measure(exactly(width), exactly(height))
        view.layout(0, 0, width, height)
        roots().forEach { it.measureAndLayoutForTest() }
    }

    /** The frame at [nanoTime], drawn: the scene's own view (a popup is another window, not in it). */
    fun frame(nanoTime: Long = time + FRAME): ImageBitmap {
        render(nanoTime)
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        view.draw(android.graphics.Canvas(bitmap))
        return bitmap.asImageBitmap()
    }

    val semanticsOwners: List<SemanticsOwner> get() = roots().map { it.semanticsOwner }

    /** A mouse press, move or release at [position] (pixels). */
    fun sendPointerEvent(type: PointerEventType, position: Offset) {
        val now = SystemClock.uptimeMillis()
        val (action, buttons) = when (type) {
            PointerEventType.Press -> { pressedAt = now; MotionEvent.ACTION_DOWN to MotionEvent.BUTTON_PRIMARY }
            PointerEventType.Release -> MotionEvent.ACTION_UP to 0
            else -> MotionEvent.ACTION_MOVE to MotionEvent.BUTTON_PRIMARY
        }
        // The window on top takes the press, as on a device: an open popup sees a press outside itself.
        val target = roots().lastOrNull()?.view?.rootView ?: view
        val from = IntArray(2).also(view::getLocationOnScreen)
        val to = IntArray(2).also(target::getLocationOnScreen)
        val x = position.x + from[0] - to[0]
        val y = position.y + from[1] - to[1]
        val properties = arrayOf(MotionEvent.PointerProperties().apply { id = 0; toolType = MotionEvent.TOOL_TYPE_MOUSE })
        val coords = arrayOf(MotionEvent.PointerCoords().apply { this.x = x; this.y = y; pressure = 1f; size = 1f })
        val event = MotionEvent.obtain(pressedAt, now, action, 1, properties, coords, 0, buttons, 1f, 1f, 0, 0, InputDevice.SOURCE_MOUSE, 0)
        target.dispatchTouchEvent(event)
        event.recycle()
        idle()
    }

    /** [key] going down ([down]) or up, sent to the window on top (an open popup, else the scene's view). */
    fun sendKeyEvent(key: Key, down: Boolean) {
        val action = if (down) android.view.KeyEvent.ACTION_DOWN else android.view.KeyEvent.ACTION_UP
        val target = roots().lastOrNull()?.view ?: view
        // A device gives the window on top the focus; here nothing does.
        if (!target.hasWindowFocus()) target.rootView.dispatchWindowFocusChanged(true)
        if (!target.hasFocus()) { target.requestFocus(); idle() }
        target.dispatchKeyEvent(android.view.KeyEvent(action, key.nativeKeyCode))
        idle()
    }

    private fun roots(): List<ViewRootForTest> {
        synchronized(created) { created.filter { it.view.activity() === activity.get() }.forEach { if (it !in roots) roots.add(it) } }
        return roots.filter { it.view.isAttachedToWindow }
    }

    override fun close() {
        activity.pause().stop().destroy()
        recomposer.cancel()
        job.cancel()
        synchronized(created) { created.removeAll { it.view.activity() === activity.get() } }
    }

    private fun idle() {
        Snapshot.sendApplyNotifications()   // state written outside a composition is seen this frame
        shadowOf(Looper.getMainLooper()).idle()
    }

    private companion object {
        const val FRAME = 16_000_000L

        /** Every Compose root created in this test process (the callback is global); each scene takes its own. */
        val created = ArrayList<ViewRootForTest>()

        fun View.activity(): Context? {
            var c: Context? = context
            while (c is ContextWrapper && c !is ComponentActivity) c = c.baseContext
            return c
        }
    }
}
