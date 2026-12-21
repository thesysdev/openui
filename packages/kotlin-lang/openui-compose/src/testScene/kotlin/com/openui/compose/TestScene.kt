package com.openui.compose

import android.content.Context
import android.content.ContextWrapper
import android.os.Looper
import android.view.View
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.BroadcastFrameClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Recomposer
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsOwner
import androidx.compose.ui.unit.Density
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import org.robolectric.Robolectric
import org.robolectric.Shadows.shadowOf

/**
 * A composition in a [ComponentActivity] under Robolectric, [width] x [height] pixels at [density], for tests
 * that compose, lay out and read the semantics tree on the JVM. As in Compose's desktop ImageComposeScene,
 * the scene has its own Recomposer and frame clock: [render] sends one frame at its time and runs the main
 * looper (effects, layout). [semanticsOwners] are this scene's roots (its view and its dialogs). The content
 * is measured with loose constraints, as on a screen that is larger than it.
 *
 * The root callback ([ViewRootForTest.onViewCreatedCallback]) and the list it fills are static: tests that use
 * a TestScene must run serially in their process (Gradle's default; no parallel JUnit execution).
 */
internal class TestScene(width: Int, height: Int, density: Density, content: @Composable () -> Unit) : AutoCloseable {
    private val activity = Robolectric.buildActivity(ComponentActivity::class.java).setup()
    private val roots = ArrayList<ViewRootForTest>()
    private var time = 0L
    private val clock = BroadcastFrameClock()
    private val job = Job()
    private val recomposer = Recomposer(Dispatchers.Main + clock + job)

    init {
        CoroutineScope(Dispatchers.Main + clock + job).launch { recomposer.runRecomposeAndApplyChanges() }
        ViewRootForTest.onViewCreatedCallback = { root -> synchronized(created) { created.add(root) } }
        val view = ComposeView(activity.get()).apply { setParentCompositionContext(recomposer) }
        activity.get().setContentView(FrameLayout(activity.get()).apply { addView(view, FrameLayout.LayoutParams(width, height)) })
        view.setContent { CompositionLocalProvider(LocalDensity provides density) { Box { content() } } }
        render(0)
    }

    /** Sends a frame at [nanoTime] and runs what it scheduled (recomposition, effects, layout). */
    fun render(nanoTime: Long = time + FRAME) {
        time = nanoTime
        idle()
        clock.sendFrame(nanoTime)
        idle()
        // Layout, as Compose's own test rule does when it waits for idle (Android lays out when it draws).
        roots().forEach { it.measureAndLayoutForTest() }
        idle()
    }


    val semanticsOwners: List<SemanticsOwner> get() = roots().map { it.semanticsOwner }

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
        Snapshot.sendApplyNotifications()   // as ImageComposeScene.render does: state written outside a composition is seen this frame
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
