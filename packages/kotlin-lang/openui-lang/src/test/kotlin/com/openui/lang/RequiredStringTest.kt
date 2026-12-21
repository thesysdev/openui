package com.openui.lang

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

@OptIn(OpenUIInternalApi::class)
class RequiredStringTest {
    @Test
    fun requiredUsesEcmaScriptWhitespace() {
        val rules = listOf(ParsedRule("required", null))
        assertEquals("This field is required", validateRules(OpenUIValue.of(" \t\n\u00A0\uFEFF"), rules))
        assertNull(validateRules(OpenUIValue.of(" Ada "), rules))
        assertNull(validateRules(OpenUIValue.of("  "), listOf(ParsedRule("minLength", OpenUIValue.of(2.0)))))
    }
}
