// Test-only components that exercise the foundation helpers through a real OpenUIView: they are listed
// only in the test library below, never in OpenUILibrary.IntelligentUI.
package com.openui.intelligentui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName
import com.openui.compose.OpenUIActionPlan
import com.openui.compose.OpenUILibrary

// Shows what the helpers see of its children, then draws them.
@OpenUIName("NodeProbe")
@OpenUIComponent
@Composable
internal fun OIUNodeProbe(children: List<OIUNode>, modifier: Modifier = Modifier) {
    Column(modifier) {
        BasicText("types=" + children.map { it.typeName }.joinToString(","))
        BasicText("flat=" + children.flattened().size + " empty=" + children.count { it.drawsNothing })
        OIUNodes(children)
    }
}

// A slot drawn with OIUSlotContent.
@OpenUIName("SlotProbe")
@OpenUIComponent
@Composable
internal fun OIUSlotProbe(content: OIUSlot, modifier: Modifier = Modifier) {
    Column(modifier) { OIUSlotContent(content) }
}

// A pressable with upstream's useRunAction.
@OpenUIName("PressProbe")
@OpenUIComponent
@Composable
internal fun OIUPressProbe(label: String, modifier: Modifier = Modifier, action: OpenUIActionPlan? = null, send: Boolean? = null) {
    val run = rememberRunAction()
    BasicText(label, modifier.oiuPressable(onClick = { run(label, action, sendLabel = send == true) }, enabled = oiuEnabled()))
}

internal val ProbeLibrary: OpenUILibrary by lazy {
    OpenUILibrary.IntelligentUI.extend(components = listOf(OIUNodeProbeComponent, OIUSlotProbeComponent, OIUPressProbeComponent))
}

/** Runs [block] on a screen drawing with [ProbeLibrary]. */
internal inline fun <T> probeScreen(block: Screen.() -> T): T {
    return Screen(library = ProbeLibrary).use { it.block() }
}
