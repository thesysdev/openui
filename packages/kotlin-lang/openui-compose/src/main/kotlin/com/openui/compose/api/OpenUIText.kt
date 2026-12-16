package com.openui.compose

import com.openui.lang.OpenUIValue

/**
 * For component libraries: JavaScript `String(value)` for display, at most [maxCharacters]
 * characters (cut on a character boundary). Arrays join with "," as JavaScript does, walked only as
 * far as the text reaches (a shared array costs at most [maxCharacters] steps); objects read
 * "[object Object]". It never throws. Inside a component prefer [OpenUIComponentContext.textOf],
 * which applies the session's text limit; use this for a tighter bound (chart labels, ticks).
 */
public fun openUIDisplayText(value: OpenUIValue, maxCharacters: Int): String = value.toJsString(maxCharacters)
