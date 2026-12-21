package com.openui.compose

import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.staticCompositionLocalOf
import com.openui.compose.runtime.Node
import com.openui.compose.runtime.NodeKind
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIInternalApi

/**
 * Told when a component's view ran, entered and left the composition. Harness only (OpenUI's own render and layout tests): not public API.
 */
@OpenUIInternalApi
public interface OpenUIRenderObserver {
    /** The component's content ran (a composition or recomposition of its entry). */
    public fun didRender(node: OpenUINodeInfo)

    /** The component entered the composition. */
    public fun didMount(node: OpenUINodeInfo)

    /** The component left the composition. */
    public fun didUnmount(node: OpenUINodeInfo)
}

/** An observer around the view receives render, mount and unmount calls. Harness only (OpenUI's own render and layout tests): not public API. */
@OpenUIInternalApi
public val LocalOpenUIRenderObserver: ProvidableCompositionLocal<OpenUIRenderObserver?> = staticCompositionLocalOf { null }

/**
 * A read-only, live view of one component instance: its type, its props as evaluated (bindings
 * read their variable), and its slot items. Reads the instance on access; it holds no copy. Harness only (OpenUI's own render and layout tests): not public API.
 */
@OpenUIInternalApi
public class OpenUINodeInfo internal constructor(internal val node: Node) {
    /** How the component is drawn. */
    @OpenUIInternalApi
    public enum class Kind { View, Part, Placeholder }

    /** Stable for the instance's life. */
    public val id: Long get() = node.id
    public val typeName: String get() = node.typeName
    public val kind: Kind get() = when (node.kind) {
        NodeKind.View -> Kind.View
        NodeKind.Part -> Kind.Part
        NodeKind.Placeholder -> Kind.Placeholder
    }

    /** Every prop in schema order; a `$binding` prop reads its variable's current value. */
    public val props: List<Pair<String, OpenUIValue>>
        get() {
            val c = node.content
            val el = c.element ?: return emptyList()
            return el.props.keys.map { k ->
                val v = c.prop(k) ?: OpenUIValue.NULL
                k to if (v is LangBinding) (node.storeValue(v.target) ?: OpenUIValue.NULL) else v
            }
        }

    /** Slot props (components and arrays) in schema order, with their items. Components held in plain object props are in [objectSlots]. */
    public val slots: List<Pair<String, List<OpenUISlotItem>>> get() = node.content.slots

    /**
     * Components held in plain object props, by dotted path (`footer.button`), in prop order. They
     * are mounted and observed like children but are not tree children (plain objects are data).
     */
    public val objectSlots: List<Pair<String, List<OpenUISlotItem>>> get() = node.content.objectSlots

    /** The component's last run declared that it draws nothing (react-ui returns null). */
    public val drawsNothing: Boolean get() = node.drawsNothing

    override fun toString(): String = "OpenUINodeInfo($id $typeName)"
}
