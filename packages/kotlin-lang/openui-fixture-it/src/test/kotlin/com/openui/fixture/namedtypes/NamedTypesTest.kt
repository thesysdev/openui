package com.openui.fixture.namedtypes

import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import com.openui.compose.OpenUILibrary
import com.openui.compose.OpenUIObject
import com.openui.compose.OpenUIValue
import com.openui.compose.OpenUIView
import com.openui.compose.rememberOpenUIState
import com.openui.fixture.LangCoreOracle
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * Named types against lang-core (resources named-types/, reference.mjs): the spec ($defs of named types
 * included) and the prompt are lang-core's; then what the new shapes read at runtime.
 */
class NamedTypesTest {
    private val oracle = LangCoreOracle("named-types")
    private val spec = OpenUIValue.fromJson(NamedTypesLibrary.specJson) as OpenUIObject

    @Test
    fun theSpecIsLangCores() {
        val expected = oracle.expectedSpec
        for (key in listOf("root", "components", "functions", "tools"))
            assertEquals(oracle.canonical(expected[key]), oracle.canonical(spec[key]), "spec.$key")
        val defs = (expected["schema"] as OpenUIObject)["\$defs"] as OpenUIObject
        val mine = (spec["schema"] as OpenUIObject)["\$defs"] as OpenUIObject
        for (name in defs.keys) assertEquals(oracle.canonical(defs[name]), oracle.canonical(mine[name]), "schema.\$defs.$name")
        // A function's result schema; a nullable result (`Double?`, zod `.nullable()`) admits null.
        val fns = (expected["schema"] as OpenUIObject)["functions"] as OpenUIObject
        val myFns = (spec["schema"] as OpenUIObject)["functions"] as OpenUIObject
        for (name in fns.keys) assertEquals(oracle.canonical((fns[name] as OpenUIObject)["returns"]), oracle.canonical((myFns[name] as OpenUIObject)["returns"]), "schema.functions.$name.returns")
        // The tool's arguments carry their KDoc descriptions (spec only; the prompt does not print them).
        assertTrue("What to look for." in NamedTypesLibrary.specJson)
    }

    @Test
    fun thePromptIsLangCoresByteForByte() {
        assertEquals(oracle.resource("expected-prompt.txt"), oracle.prompt(NamedTypesLibrary.specJson))
    }

    private fun available(): Boolean = runCatching { org.jetbrains.skiko.Library.load() }.isSuccess

    private fun drawn(library: OpenUILibrary, program: String): List<String> {
        val scene = ImageComposeScene(400, 800, Density(1f)) { OpenUIView(program, false, library, state = rememberOpenUIState()) }
        try {
            scene.render(0)
            scene.render(16_000_000)
            return scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false) }
                .flatMap { n -> n.config.getOrNull(SemanticsProperties.Text)?.map { it.text } ?: emptyList() }
        } finally {
            scene.close()
        }
    }

    @Test
    fun namedTypesChildrenUnionsAndUnionBindingsRead() {
        if (!available()) return
        val shown = drawn(NamedTypesLibrary, "root = Box([t, Icon(\"star\")], \"dark-green\", {x: 2, y: 3}, \"here\", [Text([Icon(\"a\"), Icon(\"b\")])])\n" +
            "t = Text(\"hi\", \"red\")\n")
        // The entry's value, the prop named `in`, a point; the trigger's children list; a text of icons.
        assertTrue("box darkGreen 2.0 here" in shown, shown.toString())
        assertTrue("text hi red" in shown && "icon star" in shown && "icon a" in shown && "icon b" in shown, shown.toString())
        val input = drawn(OpenUILibrary(root = InputComponent, components = listOf(InputComponent)), "\$v = 5\nroot = Input(\"n\", \$v)\n")
        assertTrue("input n 5.0" in input, "a union binding reads the number: $input")
    }

    @Test
    fun theStatementIdKeysStateAndChildrenTellTheirComponent() {
        if (!available()) return
        val lib = OpenUILibrary(root = PopoverComponent, components = listOf(PopoverComponent, IconComponent, OIUTextComponent, PickerComponent))
        val shown = drawn(lib, "root = Popover([Icon(\"x\"), t, p, \"note\"])\nt = Text(\"y\")\np = Picker(\"A1\")\n")
        assertTrue("popover icon:x, text, picker, other" in shown, shown.toString())
        assertTrue("picker p A1" in shown, "the statement's id names the field: $shown")
    }
}
