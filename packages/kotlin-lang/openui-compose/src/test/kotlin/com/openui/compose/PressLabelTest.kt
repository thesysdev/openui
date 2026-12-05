package com.openui.compose

import com.openui.compose.runtime.ReadSet
import kotlinx.coroutines.Dispatchers
import kotlin.test.Test
import kotlin.test.assertEquals

/** The label of a plain `(() -> Unit)?` action: the action's @ToAssistant message, else the component's name. */
class PressLabelTest {
    @Test
    fun theActionsMessageElseTheComponentName() {
        val s = OpenUISession(basicLibrary(), coroutineContext = Dispatchers.Unconfined)
        s.append("root = Stack([a, b])\na = Button(\"Book\", Action([@ToAssistant(\"Book the 9:40 train\")]))\nb = Button(\"Run\", Action([@Run(m)]))\nm = Mutation(\"noop\", {})")
        s.finish()
        fun ctx(i: Int): OpenUIComponentContext {
            val node = (s.rootInfo!!.slots[0].second[i] as OpenUISlotItem.Child).info.node
            return OpenUIComponentContext(node, node.content, s, ReadSet())
        }
        assertEquals("Book the 9:40 train", ctx(0).pressLabel(ctx(0).action("action")))
        assertEquals("Button", ctx(1).pressLabel(ctx(1).action("action")))
        assertEquals("Button", ctx(1).pressLabel(null))
    }
}
