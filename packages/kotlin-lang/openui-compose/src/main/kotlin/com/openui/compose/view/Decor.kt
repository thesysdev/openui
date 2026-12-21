package com.openui.compose.view

/** A string as drawn: a tab shows as one space (platform text draws tabs inconsistently). */
internal fun shown(text: String): String = text.replace('\t', ' ')
