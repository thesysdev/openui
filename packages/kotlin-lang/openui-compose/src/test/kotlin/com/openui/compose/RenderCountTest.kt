package com.openui.compose

import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.AbstractApplier
import androidx.compose.runtime.BroadcastFrameClock
import androidx.compose.runtime.Composition
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Recomposer
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshots.Snapshot
import com.openui.compose.view.LocalSession
import com.openui.compose.view.NodeHost
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import kotlin.test.Test
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import com.openui.lang.OpenUIValue

/**
 * Render counting: the observer's didRender count equals the number
 * of runs of a component's content lambda when what it reads changes (its props, streaming, a
 * binding, query state). Composes on the JVM with a no-op applier. State the lambda remembers
 * itself is the stated exception.
 */
@RunWith(RobolectricTestRunner::class)
class RenderCountTest {
    private class NoApplier : AbstractApplier<Any?>(null) {
        override fun insertTopDown(index: Int, instance: Any?) {}
        override fun insertBottomUp(index: Int, instance: Any?) {}
        override fun remove(index: Int, count: Int) {}
        override fun move(from: Int, to: Int, count: Int) {}
        override fun onClear() {}
    }

    private val runs = HashMap<String, Int>()
    private val renders = HashMap<String, Int>()
    private var bump: (() -> Unit)? = null

    private fun counter(name: String, read: (OpenUIComponentContext) -> Unit) = testComponent(name, props = listOf(OpenUIProp.string("label"), OpenUIProp.bool("on", bindable = true))) { ctx ->
        runs[name] = (runs[name] ?: 0) + 1
        read(ctx)
    }

    @Test
    fun observerCountsEveryContentRun() = runBlocking {
        var local by mutableIntStateOf(0)
        val comps = listOf(
            counter("Plain") { it.string("label") },
            counter("Streams") { it.isStreaming },
            counter("Binds") { c -> c.session.store.track("\$on", c.reads); c.binding<OpenUIValue>("on", OpenUIValue.NULL, { v -> v }, { v -> v }).value },
            counter("Queries") { c -> c.reads.add(c.session.querySignal); c.session.querySignal.value },
            OpenUIComponentDefinition("Local", props = listOf(OpenUIProp.string("label"))) { ctx ->
                var n by remember { mutableIntStateOf(0) }
                bump = { n++ }
                runs["Local"] = (runs["Local"] ?: 0) + 1
                ctx.string("label"); n
            },
            OpenUIComponentDefinition("Box", props = listOf(OpenUIProp.children("children"))) { ctx -> ctx.Children("children") },
        )
        val lib = OpenUILibrary(comps, "Box")
        val session = OpenUISession(lib, coroutineContext = Dispatchers.Unconfined)
        val observer = object : OpenUIRenderObserver {
            override fun didRender(node: OpenUINodeInfo) { renders[node.typeName] = (renders[node.typeName] ?: 0) + 1 }
            override fun didMount(node: OpenUINodeInfo) {}
            override fun didUnmount(node: OpenUINodeInfo) {}
        }
        val clock = BroadcastFrameClock()
        val job = Job()
        val scope = CoroutineScope(coroutineContext + clock + job)
        val recomposer = Recomposer(scope.coroutineContext)
        scope.launch { recomposer.runRecomposeAndApplyChanges() }
        val composition = Composition(NoApplier(), recomposer)
        suspend fun frame() {
            Snapshot.sendApplyNotifications()
            repeat(3) { yield() }
            clock.sendFrame(0L)
            repeat(3) { yield() }
        }
        composition.setContent {
            CompositionLocalProvider(LocalSession provides session, LocalOpenUIRenderObserver provides observer) {
                session.rootNode?.let { NodeHost(it) }
            }
        }
        val base = "\$on = false\nroot = Box([Plain(\"a\"), Streams(\"b\"), Binds(\"c\", \$on), Queries(\"d\"), Local(\"e\")])\n"
        session.append(base)
        frame()
        session.append("x = 1\n")          // nothing the components read
        frame()
        session.finish()                    // streaming ends
        frame()
        session.writeState("\$on", OpenUIValue.of(true))   // a binding changes
        frame()
        bump!!()                            // component-local state
        frame()
        composition.dispose()
        recomposer.cancel()
        job.cancel()
        println("runs $runs renders $renders")
        for (name in listOf("Plain", "Streams", "Binds", "Queries")) assertEquals(runs[name], renders[name], name)
        // Known limit: a change to state the content lambda remembers itself reruns only the
        // lambda (its own restart scope), which the observer does not see.
        assertEquals(2, runs["Local"])
        assertEquals(1, renders["Local"])
    }
}
