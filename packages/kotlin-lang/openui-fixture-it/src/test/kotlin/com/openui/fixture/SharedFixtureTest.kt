package com.openui.fixture

import kotlin.test.Test
import kotlin.test.assertEquals
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject

/**
 * The shared cross-platform fixture (resources shared-fixture/): the library of reference.mjs written
 * with the typed API ([FixtureLibrary]) exports react-lang's spec, and lang-core builds react-lang's
 * prompt from it, byte for byte.
 */
class SharedFixtureTest {
    private val oracle = LangCoreOracle("shared-fixture")
    private val spec = OpenUIValue.fromJson(FixtureLibrary.specJson) as OpenUIObject

    @Test
    fun theSpecIsReactLangs() {
        val expected = oracle.expectedSpec
        for (key in listOf("root", "components", "componentGroups", "tools"))
            assertEquals(oracle.canonical(expected[key]), oracle.canonical(spec[key]), "spec.$key")
    }

    @Test
    fun thePromptIsReactLangsByteForByte() {
        assertEquals(oracle.resource("expected-prompt.txt"), oracle.prompt(FixtureLibrary.specJson))
    }
}
