package com.openui.lang

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * Case-insensitive matching does not depend on the default locale: the case-folding table uses Kotlin's
 * `uppercase()`, which is locale-invariant (Locale.ROOT), so a Turkish default locale (where Java's
 * `toUpperCase()` maps `i` to `İ`) folds `i` to `I` as JavaScript does.
 */
class RegExpLocaleTest {
    @Test
    fun ignoreCaseFoldsTheSameUnderATurkishLocale() {
        val before = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("tr"))
            assertEquals("İ", "i".uppercase(Locale.getDefault()))   // the locale is in effect
            assertEquals("I", "i".uppercase())
            assertEquals(true, RegExp.test("(?i:i)", "I"))
            assertEquals(true, RegExp.test("(?i:I)", "i"))
            assertEquals(true, RegExp.test("(?i:title)", "TITLE"))
            // JavaScript: ı (U+0131) upper-cases to the ASCII I, so it stays its own value.
            assertEquals(false, RegExp.test("(?i:ı)", "I"))
        } finally {
            Locale.setDefault(before)
        }
    }
}
