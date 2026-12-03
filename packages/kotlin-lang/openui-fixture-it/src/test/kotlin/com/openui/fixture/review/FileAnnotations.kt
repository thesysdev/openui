@file:OptIn(ExperimentalFoundationApi::class)
@file:Suppress(
    "FunctionName", // class
    "UNUSED_PARAMETER",
)
@file:JvmName("RvFileAnnotations")

package com.openui.fixture.review

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import com.openui.annotations.OpenUIComponent
import com.openui.compose.OpenUIChildren

/** A component in a file with file annotations: its generated RvAnnotatedComponent.kt needs the imports below them. */
@OpenUIComponent
@Composable
fun RvAnnotated(kids: OpenUIChildren) { BasicText("kids:${kids.size}") }
