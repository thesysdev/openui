package dev.openui.compose.runtime

import dev.openui.compose.OpenUIValue

/** JavaScript truthiness; an absent value is false. */
internal fun isTruthy(v: OpenUIValue?): Boolean = v?.isTruthy == true
