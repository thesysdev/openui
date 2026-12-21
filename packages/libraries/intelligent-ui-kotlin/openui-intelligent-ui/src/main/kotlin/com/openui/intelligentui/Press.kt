// Pressing and running actions, shared by Button, IconButton, Pressable, Link and the other controls:
// upstream's `useRunAction` (lib/controls.ts) on the runtime's public trigger, and one clickable
// modifier with the library's pressed, hovered and focused look.
package com.openui.intelligentui

import androidx.compose.foundation.Indication
import androidx.compose.foundation.IndicationNodeFactory
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.FocusInteraction
import androidx.compose.foundation.interaction.HoverInteraction
import androidx.compose.foundation.interaction.Interaction
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.node.DelegatableNode
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.invalidateDraw
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.openui.compose.LocalOpenUIIsStreaming
import com.openui.compose.LocalOpenUITrigger
import com.openui.compose.OpenUIActionPlan
import kotlinx.coroutines.launch

// ---- Running an action ----

/** Runs an action prop: see [rememberRunAction]. */
@Stable
internal fun interface OIURunAction {
    /**
     * Presses [action] with [label] as the press message. Without an action: sends [label] to the
     * assistant when [sendLabel] (Button), else does nothing (IconButton, Pressable).
     */
    operator fun invoke(label: String, action: OpenUIActionPlan?, sendLabel: Boolean)
}

/**
 * Upstream's `useRunAction`: runs an action prop through the runtime's [LocalOpenUITrigger]. With no
 * action, a Button (`sendLabel = true`) sends its label to the assistant; anything else does nothing.
 * Inside a Form, a press that sends (no action, or one with a `@ToAssistant` step, a custom action or a
 * mutation `@Run`) validates the form first and stops on a failing field; a plan of only `@Set`,
 * `@Reset`, query `@Run` or `@OpenUrl` (a stepper's +) never validates.
 *
 * How: upstream decides validation with `sends(plan)`. The runtime's trigger applies exactly that rule
 * itself when called with `validateForm = true` (react-ui Button's rule, `Actions.validates`, the same
 * three step kinds), and validates only the enclosing form, so this always passes `true`: outside a
 * form nothing is validated, as upstream (`form` is null there).
 */
@Composable
internal fun rememberRunAction(): OIURunAction {
    val trigger = LocalOpenUITrigger.current
    return remember(trigger) {
        OIURunAction { label, action, sendLabel ->
            if (action != null || sendLabel) trigger(label, action, validateForm = true)
        }
    }
}

/**
 * Whether a control takes input: not [disabled] and the message is not streaming (the runtime's
 * controls are disabled while streaming, as react-lang's).
 */
@Composable
internal fun oiuEnabled(disabled: Boolean? = null): Boolean = disabled != true && !LocalOpenUIIsStreaming.current

// ---- Pressable look ----

/** A pressable's interaction state, for a control that draws its own pressed or hovered look (a solid button's inkHover). */
@Immutable
internal data class OIUPressState(val pressed: Boolean, val hovered: Boolean, val focused: Boolean)

/** The press, hover and focus state of [this] source, as snapshot state. */
@Composable
internal fun InteractionSource.oiuPressState(): OIUPressState {
    val pressed = collectIsPressedAsState().value
    val hovered = collectIsHoveredAsState().value
    val focused = collectIsFocusedAsState().value
    return OIUPressState(pressed, hovered, focused)
}

/**
 * The library's press look (upstream's `hover` and `pressed` ink washes and `focus` ring): a 5% ink
 * wash while hovered, 8% while pressed, over the content in [shape], and a 2dp focus ring.
 * [wash] false keeps only the focus ring (a control that draws its own pressed look).
 */
@Composable
internal fun rememberOIUPressIndication(shape: Shape = RectangleShape, wash: Boolean = true): Indication {
    val colors = IntelligentUITheme.colors
    return remember(colors.hover, colors.pressed, colors.focus, shape, wash) {
        OIUPressIndication(if (wash) colors.hover else Color.Transparent, if (wash) colors.pressed else Color.Transparent, colors.focus, shape)
    }
}

/**
 * Makes this element pressable the library's way: `Modifier.clickable` with [role] (Button by
 * default, read by accessibility), [enabled], [onClickLabel], and the [indication] (the library's
 * ink wash and focus ring in [shape] by default). Pass your own [interactionSource] to read its state
 * with [oiuPressState]. Pair it with [rememberRunAction] and [oiuEnabled]:
 *
 * ```kotlin
 * val run = rememberRunAction()
 * Box(Modifier.oiuPressable(onClick = { run(label, action, sendLabel = true) }, enabled = oiuEnabled(disabled), shape = shape))
 * ```
 */
@Composable
internal fun Modifier.oiuPressable(
    onClick: () -> Unit,
    enabled: Boolean = true,
    role: Role? = Role.Button,
    shape: Shape = RectangleShape,
    interactionSource: MutableInteractionSource? = null,
    indication: Indication? = rememberOIUPressIndication(shape),
    onClickLabel: String? = null,
): Modifier = clickable(interactionSource, indication, enabled, onClickLabel, role, onClick)

private class OIUPressIndication(
    private val hover: Color,
    private val pressed: Color,
    private val focus: Color,
    private val shape: Shape,
) : IndicationNodeFactory {
    override fun create(interactionSource: InteractionSource): DelegatableNode = Node(interactionSource)

    override fun equals(other: Any?): Boolean = other is OIUPressIndication && other.hover == hover &&
        other.pressed == pressed && other.focus == focus && other.shape == shape

    override fun hashCode(): Int = ((hover.hashCode() * 31 + pressed.hashCode()) * 31 + focus.hashCode()) * 31 + shape.hashCode()

    private inner class Node(private val source: InteractionSource) : Modifier.Node(), DrawModifierNode {
        private val presses = ArrayList<Interaction>()
        private val hovers = ArrayList<Interaction>()
        private val focuses = ArrayList<Interaction>()

        override fun onAttach() {
            coroutineScope.launch {
                source.interactions.collect { i ->
                    when (i) {
                        is PressInteraction.Press -> presses.add(i)
                        is PressInteraction.Release -> presses.remove(i.press)
                        is PressInteraction.Cancel -> presses.remove(i.press)
                        is HoverInteraction.Enter -> hovers.add(i)
                        is HoverInteraction.Exit -> hovers.remove(i.enter)
                        is FocusInteraction.Focus -> focuses.add(i)
                        is FocusInteraction.Unfocus -> focuses.remove(i.focus)
                    }
                    invalidateDraw()
                }
            }
        }

        override fun ContentDrawScope.draw() {
            drawContent()
            val wash = when {
                presses.isNotEmpty() -> pressed
                hovers.isNotEmpty() -> hover
                else -> Color.Transparent
            }
            val focused = focuses.isNotEmpty()
            if (wash.alpha == 0f && !focused) return
            val outline = shape.createOutline(size, layoutDirection, this)
            if (wash.alpha > 0f) drawOutline(outline, wash)
            if (focused) drawOutline(outline, focus, style = Stroke(width = 2.dp.toPx()))
        }
    }
}
