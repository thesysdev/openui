package dev.openui.compose.view

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.staticCompositionLocalOf
import dev.openui.compose.LocalOpenUIForm
import dev.openui.compose.LocalOpenUIRenderObserver
import dev.openui.compose.InspectedNode
import dev.openui.compose.OpenUIComponentContext
import dev.openui.compose.OpenUISession
import dev.openui.compose.OpenUIValue
import dev.openui.compose.runtime.NodeHosting
import androidx.compose.runtime.remember
import dev.openui.compose.runtime.Node
import dev.openui.compose.runtime.NodeKind
import dev.openui.compose.runtime.NodeRun
import dev.openui.compose.runtime.ReadSet

/** The session the views of one message belong to. */
internal val LocalSession = staticCompositionLocalOf<OpenUISession> { error("OpenUI views must be inside OpenUIView") }

/**
 * The one composable every component instance goes through (react-lang RenderNode): it reads
 * the node's content, runs the component's content with a fresh context, reads again what that
 * run read (so any change restarts this entry, and the observer counts every run), then tells
 * the optional observer. A part (a model) placed on its own draws nothing (react-ui returns null); a
 * placeholder draws an empty box. With [LocalOpenUILayoutInspection] on, the view is marked for
 * layout tests ([InspectedNode]).
 */
@Composable
internal fun NodeHost(node: Node) {
    val session = LocalSession.current
    val content = node.content
    // The form this view is drawn in (react-lang FormNameContext), before the component reads it; cleared
    // when this view leaves (unless another view of the node took over).
    val token = remember { Any() }
    node.hosting = NodeHosting(token, LocalOpenUIForm.current)
    DisposableEffect(node, token) { onDispose { if (node.hosting?.token === token) node.hosting = null } }
    when (node.kind) {
        NodeKind.View -> {
            val reads = ReadSet()
            val run = NodeRun()
            val ctx = OpenUIComponentContext(node, content, session, reads, run)
            InspectedNode(node) { node.definition.content(ctx) }
            reads.replay()
            node.drawsNothing = run.drawsNothing
            val reports = run.reports
            // After the composition commits: the session republishes errors only when they changed.
            SideEffect { session.setComponentReports(node, reports) }
            run.afterRun = { session.postComponentReports(node, run.reports) }
        }
        NodeKind.Placeholder -> Box {}
        NodeKind.Part -> Unit
    }
    val observer = LocalOpenUIRenderObserver.current
    if (observer != null) {
        observer.didRender(node.info)
        DisposableEffect(node) {
            observer.didMount(node.info)
            onDispose { observer.didUnmount(node.info) }
        }
    }
    if (node.kind == NodeKind.View) {
        // Applied once the main loop is free: when the whole view leaves, the session is deactivated by
        // then and tells the app nothing (no `[]` on unmount, as react-lang).
        DisposableEffect(node) { onDispose { session.postComponentReports(node, null) } }
    }
}
