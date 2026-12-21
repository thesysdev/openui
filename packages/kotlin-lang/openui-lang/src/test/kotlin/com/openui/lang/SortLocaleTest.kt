package com.openui.lang

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals

/**
 * `@Sort` orders text as `localeCompare` does in the user's language (react-lang in a browser): in Swedish
 * ä and Ö come after z (QA 62). Amounts written as text keep react-lang's order (QA 55).
 */
class SortLocaleTest {
    private val library = Library.fromJson(javaClass.getResource("/stack-input-library.json")!!.readText())

    private fun sorted(list: String): List<String> {
        val tree = library.parse("root = Stack(@Sort($list))").evaluateRoot(EvaluationContext())!!
        return (tree.props["children"] as OpenUIArray).items.map { it.toJsString() }
    }

    private fun <T> under(tag: String, block: () -> T): T {
        val before = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag(tag))
            return block()
        } finally {
            Locale.setDefault(before)
        }
    }

    private val words = "[\"ä\", \"z\", \"a\", \"Ölberg\", \"Zebra\", \"o\"]"

    @Test
    fun textFollowsTheUsersLanguage() {
        assertEquals(listOf("a", "o", "z", "Zebra", "ä", "Ölberg"), under("sv-SE") { sorted(words) })
        assertEquals(listOf("a", "ä", "o", "Ölberg", "z", "Zebra"), under("en-US") { sorted(words) })
    }

    @Test
    fun amountsWrittenAsTextKeepReactsOrder() {
        // Computed with react-lang's comparator in Node: numbers and numeric strings by value, the rest by text.
        assertEquals(listOf("9", "10", "2,500"), under("en-US") { sorted("[9, 10, \"2,500\"]") })
        assertEquals(listOf("9", "10", "2,500"), under("en-US") { sorted("[\"9\", \"10\", \"2,500\"]") })
    }
}
