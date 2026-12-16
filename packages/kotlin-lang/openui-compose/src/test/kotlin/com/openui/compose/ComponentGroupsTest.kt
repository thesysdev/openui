package com.openui.compose

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import com.openui.lang.OpenUIValue
import com.openui.lang.OpenUIObject

/** Typed, ordered component groups: `componentGroups = listOf(OpenUIGroup("Travel", listOf(...), notes))`. */
class ComponentGroupsTest {
    private fun component(name: String) = testComponent(name, props = emptyList()) {}
    private val flight = component("FlightCard")
    private val hotel = component("HotelCard")
    private val seat = component("SeatPicker")
    private val extra = component("Extra")

    private fun groups(lib: OpenUILibrary): String =
        ((OpenUIValue.fromJson(lib.specJson) as OpenUIObject)["componentGroups"] ?: OpenUIValue.NULL).toJson()

    @Test
    fun listOrderIsThePromptOrderAndNotesAreLangCoreShape() {
        val lib = OpenUILibrary(
            root = flight,
            components = listOf(flight, hotel, seat),
            componentGroups = listOf(
                OpenUIGroup("Travel", listOf(flight, hotel)),
                OpenUIGroup("Forms", listOf(seat), notes = listOf("Wrap fields in a Form.")),
            ),
        )
        assertEquals(
            """[{"name":"Travel","components":["FlightCard","HotelCard"]},{"name":"Forms","components":["SeatPicker"],"notes":["Wrap fields in a Form."]}]""",
            groups(lib),
        )
        val reversed = OpenUILibrary(root = flight, components = listOf(flight, hotel, seat),
            componentGroups = listOf(OpenUIGroup("Forms", listOf(seat)), OpenUIGroup("Travel", listOf(flight, hotel))))
        assertTrue(groups(reversed).indexOf("Forms") < groups(reversed).indexOf("Travel"))
    }

    @Test
    fun theComponentListOrderIsThePromptOrderAndTheRootIsExplicit() {
        val lib = OpenUILibrary(root = seat, components = listOf(hotel, seat, flight))
        assertEquals(listOf("HotelCard", "SeatPicker", "FlightCard"), lib.componentNames)
        assertEquals("SeatPicker", lib.root)
        assertFailsWith<OpenUILibraryException> { OpenUILibrary(root = extra, components = listOf(flight)) }
    }

    @Test
    fun aGroupNamingAnUnregisteredComponentFails() {
        val e = assertFailsWith<OpenUILibraryException> {
            OpenUILibrary(root = flight, components = listOf(flight), componentGroups = listOf(OpenUIGroup("Travel", listOf(flight, hotel))))
        }
        assertTrue("HotelCard" in e.message!! && "Travel" in e.message!!, e.message)
        val base = OpenUILibrary(root = flight, components = listOf(flight))
        assertFailsWith<OpenUILibraryException> { base.extend(componentGroups = listOf(OpenUIGroup("Travel", listOf(hotel)))) }
        assertFailsWith<OpenUILibraryException> { OpenUILibrary(listOf(flight), componentGroups = listOf(OpenUIComponentGroup("Travel", listOf("HotelCard")))) }
    }

    @Test
    fun sameNameGroupsAndARepeatedNameAreKeptAsReactLangKeepsThem() {
        // react-lang createLibrary({componentGroups: [{name: "A", components: ["FlightCard", "HotelCard"]},
        // {name: "A", components: ["HotelCard", "HotelCard"]}]}).toSpec().componentGroups is the same list.
        val lib = OpenUILibrary(
            root = flight,
            components = listOf(flight, hotel),
            componentGroups = listOf(OpenUIGroup("A", listOf(flight, hotel)), OpenUIGroup("A", listOf(hotel, hotel))),
        )
        val expected = """[{"name":"A","components":["FlightCard","HotelCard"]},{"name":"A","components":["HotelCard","HotelCard"]}]"""
        assertEquals(expected, groups(lib))
        assertEquals(expected, groups(lib.extend(components = listOf(extra))))
    }

    @Test
    fun extendAddsGroupsAfterTheBaseGroupsAndKeepsASameNameGroupApart() {
        val base = OpenUILibrary(
            root = flight,
            components = listOf(flight, hotel, seat),
            componentGroups = listOf(OpenUIGroup("Travel", listOf(flight, hotel)), OpenUIGroup("Forms", listOf(seat))),
        )
        val lib = base.extend(
            components = listOf(extra),
            componentGroups = listOf(OpenUIGroup("More", listOf(extra), listOf("Note.")), OpenUIGroup("Travel", listOf(extra))),
        )
        assertEquals(
            """[{"name":"Travel","components":["FlightCard","HotelCard"]},{"name":"Forms","components":["SeatPicker"]},{"name":"More","components":["Extra"],"notes":["Note."]},{"name":"Travel","components":["Extra"]}]""",
            groups(lib),
        )
    }

    @Test
    fun groupsByComponentNameWriteTheSpec() {
        val lib = OpenUILibrary(listOf(flight, hotel), componentGroups = listOf(OpenUIComponentGroup("Travel", listOf("FlightCard"), listOf("n"))))
        assertEquals("""[{"name":"Travel","components":["FlightCard"],"notes":["n"]}]""", groups(lib))
    }
}
