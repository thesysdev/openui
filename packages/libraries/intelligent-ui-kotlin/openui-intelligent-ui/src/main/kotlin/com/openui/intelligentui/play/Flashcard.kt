package com.openui.intelligentui

import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.hideFromAccessibility
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.openui.annotations.OpenUIComponent
import com.openui.annotations.OpenUIName

/** Card that flips between front and back when tapped. Put several in a Carousel or Grid. */
@OpenUIName("Flashcard")
@OpenUIComponent
@Composable
public fun OIUFlashcard(
    front: OIUSlot,
    back: OIUSlot,
    modifier: Modifier = Modifier,
    hint: String? = null,
) {
    // Saved: the card stays turned through a rotation, and when its message scrolls out of a lazy list and back.
    var flipped by rememberSaveable { mutableStateOf(false) }
    val turn by animateFloatAsState(
        if (flipped) 180f else 0f,
        tween(450, easing = CubicBezierEasing(0.3f, 0.7f, 0.3f, 1f)),
        label = "Flashcard flip",
    )
    val theme = IntelligentUITheme.current
    val shape = RoundedCornerShape(theme.radii.xl)
    val interaction = remember { MutableInteractionSource() }
    val border = if (interaction.oiuPressState().hovered) theme.colors.borderStrong else theme.colors.border
    Box(
        modifier.fillMaxWidth().heightIn(min = 168.dp)
            .semantics { toggleableState = ToggleableState(flipped) }
            .oiuPressable(
                onClick = { flipped = !flipped },
                role = Role.Button,
                shape = shape,
                interactionSource = interaction,
                indication = rememberOIUPressIndication(shape, wash = false),
                onClickLabel = "Flip card",
            ),
        contentAlignment = Alignment.Center,
    ) {
        val showBack = turn >= 90f
        val angle = if (showBack) turn - 180f else turn
        Box(
            Modifier.fillMaxWidth().heightIn(min = 168.dp)
                .graphicsLayer {
                    rotationY = angle
                    cameraDistance = 900.dp.toPx()
                },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                Modifier.matchParentSize()
                    .background(if (showBack) theme.colors.surface else theme.colors.canvas, shape)
                    .border(1.dp, border, shape),
            )
            FlashcardFace(front, Modifier.faceVisibility(!showBack), back = false, hidden = flipped)
            FlashcardFace(back, Modifier.faceVisibility(showBack), back = true, hidden = !flipped)
            BasicText(
                hint?.takeIf { it.isNotEmpty() } ?: "Tap to flip",
                Modifier.align(Alignment.BottomCenter).faceVisibility(!showBack)
                    .padding(horizontal = 18.dp, vertical = 10.dp).hiddenFace(flipped),
                style = theme.typography.caption.copy(fontSize = 11.sp, color = theme.colors.faint),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        // The overlay wins pointer hit testing over both faces. The parent supplies the
        // keyboard action and semantics while nested face content stays mounted.
        Box(Modifier.matchParentSize().pointerInput(Unit) {
            detectTapGestures { flipped = !flipped }
        })
    }
}

private fun Modifier.faceVisibility(visible: Boolean): Modifier = graphicsLayer {
    alpha = if (visible) 1f else 0f
}

private fun Modifier.hiddenFace(hidden: Boolean): Modifier =
    if (hidden) clearAndSetSemantics { hideFromAccessibility() } else this

@Composable
private fun FlashcardFace(slot: OIUSlot, modifier: Modifier = Modifier, back: Boolean, hidden: Boolean) {
    val theme = IntelligentUITheme.current
    val style = if (back) {
        theme.typography.textMd.copy(fontWeight = theme.typography.medium, lineHeight = 20.8.sp)
    } else {
        theme.typography.titleLg.copy(letterSpacing = (-0.4).sp)
    }
    Column(
        modifier.hiddenFace(hidden)
            .padding(start = 18.dp, end = 18.dp, top = 20.dp, bottom = 30.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(theme.spacing.inner),
    ) {
        OIUPlace(if (back) "back" else "front") { OIUSlotContent(slot, style = style.copy(color = theme.colors.ink, textAlign = TextAlign.Center)) }
    }
}
