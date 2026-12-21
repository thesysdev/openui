package com.openui.compose.view

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp

/**
 * react-lang DefaultRendererContent: while a query loads, the content is dimmed to half opacity
 * under a [spinner] and marked busy ("Loading") for accessibility; the content stays mounted.
 */
@Composable
internal fun LoadingFrame(loading: Boolean, modifier: Modifier, spinner: Boolean = true, content: @Composable () -> Unit) {
    Box(modifier.then(if (loading) Modifier.semantics { stateDescription = "Loading" } else Modifier)) {
        Box(Modifier.fillMaxWidth().then(if (loading) Modifier.alpha(0.5f) else Modifier), propagateMinConstraints = true) { content() }
        if (loading && spinner) Spinner(Modifier.align(Alignment.TopCenter))
    }
}

/** A three-quarter ring in react-lang's spinner blue (DrawScope primitives only). */
@Composable
private fun Spinner(modifier: Modifier) {
    Canvas(modifier.size(24.dp)) {
        val w = 2.5.dp.toPx()
        drawArc(SpinnerColor, -90f, 270f, useCenter = false, style = Stroke(w, cap = StrokeCap.Round))
    }
}

/** react-lang's Spinner `borderTopColor`. */
private val SpinnerColor = Color(0xFF3B82F6)
