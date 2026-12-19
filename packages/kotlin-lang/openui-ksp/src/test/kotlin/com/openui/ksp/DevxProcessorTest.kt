package com.openui.ksp

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * The v1 developer API through the processor (KSP2 in process): components and their classes,
 * actions, bindings, children, unions, objects, tools, and every build error with its fix.
 * Generated code compiles and runs end to end in :openui-fixture-it.
 */
class DevxProcessorTest {
    private fun process(source: String, options: Map<String, String> = emptyMap()) = ProcessorTest().process(source, options)
    private fun process(sources: Map<String, String>, options: Map<String, String>) = ProcessorTest().process(sources, options)

    private val q = "$"
    private val devx = """
        package d

        import androidx.compose.runtime.Composable
        import androidx.compose.ui.Modifier
        import com.openui.annotations.OpenUIAction
        import com.openui.annotations.OpenUIComponent
        import com.openui.annotations.OpenUIFunction
        import com.openui.annotations.OpenUITool
        import com.openui.compose.OpenUIActionPlan
        import com.openui.compose.OpenUIBinding
        import com.openui.compose.OpenUIChildren
        import com.openui.compose.OpenUIRules
        import com.openui.lang.OpenUIValue
        import kotlinx.serialization.SerialName

        enum class Tone { calm, @SerialName("LOUD") Loud, `extra-loud` }
        enum class Level(val value: Int) { Low(1), High(2) }
        data class Column(val key: String, val label: String? = null, val width: Double = 1.0)

        sealed interface Item {
            @JvmInline value class Card(val v: CardComponent) : Item
            @JvmInline value class Text(val v: String) : Item
        }

        /** Copies text. */
        @OpenUIAction data class Copy(val text: String, val times: Int = 1)

        /** Refreshes. */
        @OpenUIAction data object Refresh

        /** A card. */
        @OpenUIComponent
        @Composable
        fun Card(
            title: String,
            count: Int = 3,
            tone: Tone = Tone.Loud,
            level: Level = Level.High,
            meta: Map<String, String>,
            columns: List<Column>,
            item: Item,
            items: List<Item>? = null,
            next: CardComponent? = null,
            cards: List<CardComponent>,
            kids: OpenUIChildren,
            more: OpenUIChildren? = null,
            onTap: OpenUIActionPlan? = null,
            any: OpenUIValue? = null,
            modifier: Modifier = Modifier,
        ) {}

        /** A seat. */
        @OpenUIComponent
        @Composable
        fun Seat(name: String, rules: OpenUIRules? = null, value: OpenUIBinding<String?>) {}

        @OpenUIComponent
        @Composable
        fun Counter(count: OpenUIBinding<Int>, tone: OpenUIBinding<Tone?>, tags: OpenUIBinding<List<String>?>) {}

        /** Formats a price. */
        @OpenUIFunction
        fun formatPrice(amount: Double, currency: String = "EUR"): String = "${q}amount ${q}currency"

        data class Flight(val code: String, val price: Double)

        /** Search flights between two airports. */
        @OpenUITool data class SearchFlights(val from: String, val to: String, val date: String? = null, val seats: Int = 1) : OpenUITool.Returns<List<Flight>>

        /** A link preview. */
        @OpenUITool data class GetURLPreview(val url: String) : OpenUITool.Returns<Map<String, String>>

        /** Pings. */
        @com.openui.annotations.OpenUIName("ping_server") @OpenUITool data object Ping : OpenUITool.Returns<Unit>

        val AppLibrary = 1
    """

    @Test
    fun componentsGetAClassWhoseCompanionIsTheDefinition() {
        val run = process(devx)
        assertEquals(emptyList(), run.errors)
        val cls = run.generated.getValue("CardComponent.kt")
        for (s in listOf(
            "@com.openui.annotations.OpenUIComponentName(\"Card\")",
            // The props are the class's fields, typed as written; the constructor is the generated reader's.
            "public class CardComponent internal constructor(",
            "    private val __openui_v_title: String,\n    private val __openui_v_count: Int,\n    private val __openui_v_tone: Tone,",
            "    private val __openui_v_onTap: OpenUIActionPlan?,\n    private val __openui_v_any: OpenUIValue?,\n) {",
            // In a message each field reads its own state: a parent reading `title` reruns only when the title changes.
            "    public val title: String get() { val l = __openui_live; return if (l != null) l.field(0) { it.__openui_v_title } else __openui_v_title }",
            "    public val cards: List<CardComponent> get() {",
            "    public val kids: OpenUIChildren get() {",
            // Two handles of the same child are equal whatever their props.
            "(if (__openui_live != null) other.__openui_live != null else other.__openui_live == null && other.__openui_v_title == __openui_v_title",
            "public operator fun invoke(modifier: androidx.compose.ui.Modifier = androidx.compose.ui.Modifier) {",
            // `modifier` is the caller's: passed on, never a field.
            "else Card(title = title, count = count, tone = tone, level = level, meta = meta, columns = columns, item = item, items = items, next = next, cards = cards, kids = kids, more = more, onTap = onTap, any = any, modifier = modifier)",
            "public companion object : com.openui.compose.OpenUIComponentDefinition(",
            "name = \"Card\",",
            "description = \"A card.\",",
            "props = __openui_Card_props(),",
            "content = { __openui_ctx -> __openui_Card_content(__openui_ctx) },",
            // `child.component(CardComponent)` reads a child as this handle.
            "), com.openui.compose.OpenUITypedComponent<CardComponent> {",
            "override val handleClass: Class<CardComponent> get() = CardComponent::class.java",
            // A preview takes the props, with the defaults as written.
            "public fun preview(title: String, count: Int = 3, tone: Tone = Tone.Loud, level: Level = Level.High, meta: Map<String, String>, columns: List<Column>, item: Item, " +
                "items: List<Item>? = null, next: CardComponent? = null, cards: List<CardComponent>, kids: OpenUIChildren, more: OpenUIChildren? = null, onTap: OpenUIActionPlan? = null, any: OpenUIValue? = null): CardComponent",
            "public fun of(parent: com.openui.compose.OpenUIComponentContext, child: com.openui.compose.OpenUIChild): CardComponent? =",
            "__openui_decoder.handle(parent, child) { __openui_live, __openui_now -> CardComponent(child, __openui_live, __openui_now.__openui_v_title, ",
            "com.openui.compose.OpenUIDecoder(CardComponent::class.java) { __openui_ctx -> __openui_Card_read(__openui_ctx) }",
            // The source file's imports, so the types written there mean the same here.
            "import com.openui.compose.OpenUIChildren\n",
        )) assertTrue(s in cls, "missing `$s` in\n$cls")
        val card = run.generated.getValue("CardOpenUIComponent.kt")
        for (s in listOf(
            "OpenUIProp.of(\"count\", OpenUIPropType.Number, required = true, default = OpenUIValue.of(3.0))",
            "?.let { __openui_x -> if (__openui_x != kotlin.math.floor(__openui_x)) __openui_ctx.reportRounded(\"count\") }",
            // Enum values are the entry names as written; @SerialName is not read.
            "OpenUIProp.of(\"tone\", OpenUIPropType.Choice(listOf(\"calm\", \"Loud\", \"extra-loud\")), required = true, default = OpenUIValue.of(\"Loud\"))",
            "\"extra-loud\" -> d.Tone.`extra-loud`",
            "OpenUIProp.of(\"level\", OpenUIPropType.IntChoice(listOf(1, 2)), required = true, default = OpenUIValue.of(2.0))",
            "OpenUIProp.of(\"meta\", OpenUIPropType.Record(OpenUIPropType.Text), required = true)",
            "OpenUIProp.of(\"columns\", OpenUIPropType.ArrayOf(OpenUIPropType.ObjectOf(listOf(OpenUIProp.of(\"key\", OpenUIPropType.Text, required = true), " +
                "OpenUIProp.of(\"label\", OpenUIPropType.Text), OpenUIProp.of(\"width\", OpenUIPropType.Number, required = true, default = OpenUIValue.of(1.0))))), required = true)",
            "OpenUIProp.of(\"item\", OpenUIPropType.Union(listOf(OpenUIPropType.Component(listOf(\"Card\")), OpenUIPropType.Text)), required = true)",
            "OpenUIProp.of(\"items\", OpenUIPropType.ArrayOf(OpenUIPropType.Union(listOf(OpenUIPropType.Component(listOf(\"Card\")), OpenUIPropType.Text))))",
            "OpenUIProp.of(\"next\", OpenUIPropType.Component(listOf(\"Card\")))",
            "OpenUIProp.of(\"cards\", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf(\"Card\"))), required = true)",
            "OpenUIProp.of(\"kids\", OpenUIPropType.ArrayOf(OpenUIPropType.AnyValue), required = true)",
            "val kids = __openui_ctx.anyChildren(\"kids\")",
            "OpenUIProp.of(\"more\", OpenUIPropType.ArrayOf(OpenUIPropType.AnyValue))",
            "OpenUIProp.of(\"onTap\", OpenUIPropType.Action)",
            "val onTap = __openui_ctx.actionPlan(\"onTap\")",
            "OpenUIProp.of(\"any\", OpenUIPropType.AnyValue)",
            // One reader for the component's own draw and for a parent reading it.
            "internal fun __openui_Card_read(__openui_ctx: OpenUIComponentContext): CardComponent? {",
            "return CardComponent(null, null, title, count, tone, level, meta, columns, item, items, next, cards, kids, more, onTap, any)",
            "val __openui_it = CardComponent.__openui_decoder.drawn(__openui_ctx) ?: run { __openui_ctx.drawsNothing(); return }",
            // The component's own controls press through LocalOpenUITrigger; OpenUIForm works for it.
            "OpenUIComponentBody(__openui_ctx) {",
            "title = __openui_it.title,",
        )) assertTrue(s in card, "missing `$s` in\n$card")
        assertTrue("\"modifier\"" !in card && "role =" !in card, card)
    }

    @Test
    fun bindingsAndFormFields() {
        val run = process(devx)
        assertEquals(emptyList(), run.errors)
        // A field is an ordinary component: no role from its signature; its body calls rememberOpenUIField.
        val seat = run.generated.getValue("SeatOpenUIComponent.kt")
        for (s in listOf(
            "OpenUIProp.of(\"name\", OpenUIPropType.Text, required = true)",
            "OpenUIProp.of(\"rules\", OpenUIRules.type)",
            // Optional: the value type is nullable.
            "OpenUIProp.of(\"value\", OpenUIPropType.Text, bindable = true)",
            "val value = __openui_ctx.binding<kotlin.String?>(\"value\", null, { __openui_v -> __openui_v.stringOrNull() ?: __openui_v.toJsString() }, { __openui_x -> if (__openui_x == null) OpenUIValue.NULL else OpenUIValue.of(__openui_x) })",
        )) assertTrue(s in seat, "missing `$s` in\n$seat")
        assertTrue("role =" !in seat, seat)
        val counter = run.generated.getValue("CounterOpenUIComponent.kt")
        for (s in listOf(
            "OpenUIProp.of(\"count\", OpenUIPropType.Number, required = true, bindable = true)",
            // Required: without a value yet (a pending `$variable`) the component draws nothing, its parent still holds it.
            "if (!__openui_ctx.has(\"count\")) { __openui_ctx.markPending() }",
            "__openui_ctx.binding<kotlin.Int>(\"count\", 0, ",
            "OpenUIProp.of(\"tone\", OpenUIPropType.Choice(listOf(\"calm\", \"Loud\", \"extra-loud\")), bindable = true)",
            "__openui_ctx.binding<d.Tone?>(\"tone\", null, ",
            "OpenUIProp.of(\"tags\", OpenUIPropType.ArrayOf(OpenUIPropType.Text), bindable = true)",
            "__openui_ctx.binding<kotlin.collections.List<kotlin.String>?>(\"tags\", null, ",
        )) assertTrue(s in counter, "missing `$s` in\n$counter")
    }

    @Test
    fun actionsAndToolsAreGeneratedValues() {
        val run = process(devx)
        assertEquals(emptyList(), run.errors)
        val copy = run.generated.getValue("CopyOpenUIAction.kt")
        assertTrue("public val CopyAction: OpenUIActionDefinition<d.Copy> = OpenUIActionDefinition(" in copy, copy)
        assertTrue("OpenUIProp.of(\"times\", OpenUIPropType.Number, required = true, default = OpenUIValue.of(1.0))" in copy, copy)
        // The KDoc points to the declaration and says where the value is used.
        assertTrue(" * The OpenUI action for [d.Copy]" in copy && "`actions = listOf(CopyAction)`" in copy && "`openUIActions { on(CopyAction) { ... } }`" in copy, copy)
        // An object action has no params and decodes as itself.
        val refresh = run.generated.getValue("RefreshOpenUIAction.kt")
        assertTrue("public val RefreshAction: OpenUIActionDefinition<d.Refresh>" in refresh, refresh)
        assertTrue("params = listOf(\n    )," in refresh && "): d.Refresh? = d.Refresh" in refresh, refresh)
        val search = run.generated.getValue("SearchFlightsOpenUITool.kt")
        for (s in listOf(
            // Typed with the arguments and the result, so the result is written without casts.
            "public val SearchFlightsTool: OpenUIToolDefinition<d.SearchFlights, kotlin.collections.List<d.Flight>> = OpenUIToolDefinition(",
            " * The OpenUI tool for [d.SearchFlights]",
            "`tools = listOf(SearchFlightsTool)`",
            "`openUITools { on(SearchFlightsTool) { args -> ... } }`",
            "name = \"search_flights\",",
            "description = \"Search flights between two airports.\",",
            "OpenUIProp.of(\"date\", OpenUIPropType.Text)",
            "OpenUIProp.of(\"seats\", OpenUIPropType.Number, required = true, default = OpenUIValue.of(1.0))",
            "returns = OpenUIPropType.ArrayOf(OpenUIPropType.ObjectOf(listOf(OpenUIProp.of(\"code\", OpenUIPropType.Text, required = true), OpenUIProp.of(\"price\", OpenUIPropType.Number, required = true)))),",
            "valueName = \"SearchFlightsTool\",",
            "encode = { __openui_result -> ",
        )) assertTrue(s in search, "missing `$s` in\n$search")
        assertTrue(" as?" !in search.substringAfter("encode = "), search)
        val preview = run.generated.getValue("GetURLPreviewOpenUITool.kt")
        assertTrue("name = \"get_url_preview\"," in preview, preview)
        assertTrue("public val GetURLPreviewTool: OpenUIToolDefinition<d.GetURLPreview, kotlin.collections.Map<kotlin.String, kotlin.String>>" in preview, preview)
        // The acronym rule, a name set on the annotation, and a tool without arguments or result.
        val ping = run.generated.getValue("PingOpenUITool.kt")
        assertTrue("public val PingTool: OpenUIToolDefinition<d.Ping, kotlin.Unit>" in ping, ping)
        assertTrue("name = \"ping_server\"," in ping && "returns = null," in ping && "encode = { _ -> OpenUIValue.NULL }" in ping, ping)
        // No registry and no service file.
        assertTrue(run.generated.keys.none { "Registry" in it || it.startsWith("com.openui.compose.") }, run.generated.keys.toString())
        // Functions keep their generated value; nothing else is aggregated.
        val fn = run.generated.getValue("FormatPriceOpenUIFunction.kt")
        assertTrue("public val FormatPriceFunction: OpenUIFunctionDefinition" in fn && "returns = OpenUIPropType.Text" in fn, fn)
        assertTrue(run.generated.keys.none { "OpenUIComponents" in it }, run.generated.keys.toString())
    }

    @Test
    fun toolNamesAreSnakeCaseWithAcronyms() {
        for ((cls, name) in listOf("SearchFlights" to "search_flights", "GetURLPreview" to "get_url_preview", "URL" to "url",
            "Ping" to "ping", "GetV2Data" to "get_v2_data", "HTTPServerStatus" to "http_server_status")) assertEquals(name, toolName(cls), cls)
    }

    @Test
    fun theExportedLibraryIsNamedInGradle() {
        val src = devx.replace("val AppLibrary = 1", "val AppLibrary: com.openui.compose.OpenUILibrary = com.openui.compose.OpenUILibrary(root = CardComponent, components = listOf(CardComponent))")
        val run = process(src, mapOf("openui.library" to "AppLibrary"))
        assertEquals(emptyList(), run.errors)
        assertEquals("d.InputKt.AppLibrary\n", run.generated["exported-library.txt"])
        val missing = process(src, mapOf("openui.library" to "Nope"))
        assertTrue(missing.errors.isEmpty() && missing.warnings.any { "openui { library = \"Nope\" }" in it }, missing.warnings.toString())
        val wrong = process(devx, mapOf("openui.library" to "AppLibrary"))
        assertTrue(wrong.errors.any { "not a `val` of type OpenUILibrary" in it.second }, wrong.errors.toString())
    }

    private val libraryFile = """
        package p

        import androidx.compose.runtime.Composable
        import com.openui.annotations.OpenUIComponent
        import com.openui.compose.OpenUILibrary

        @OpenUIComponent @Composable fun Card(title: String) {}

        val AppLibrary: OpenUILibrary = OpenUILibrary(root = CardComponent, components = listOf(CardComponent))
    """

    /** The library in AppLibrary.kt, [options] in Options.kt, with `openui { library = "AppLibrary"; promptOptions = [name] }`. */
    private fun withPromptOptions(name: String, options: String, extra: Map<String, String> = emptyMap()) = process(
        mapOf("src/p/AppLibrary.kt" to libraryFile, "src/p/Options.kt" to "package p\n\nimport com.openui.compose.OpenUIPromptOptions\n\n$options"),
        mapOf("openui.library" to "AppLibrary", "openui.promptOptions" to name) + extra,
    )

    @Test
    fun thePromptOptionsAreFoundInAnyFileOrObjectOfTheModule() {
        for ((name, options, reference) in listOf(
            Triple("AppPromptOptions", "val AppPromptOptions = OpenUIPromptOptions(additionalRules = listOf(\"Be brief.\"))", "p.OptionsKt.AppPromptOptions"),
            Triple("AppPromptOptions", "internal val AppPromptOptions: OpenUIPromptOptions by lazy { OpenUIPromptOptions() }", "p.OptionsKt.AppPromptOptions"),
            Triple("Orders", "object Prompts { val Orders = OpenUIPromptOptions(editMode = true) }", "p.Prompts.Orders"),
            Triple("p.AppPromptOptions", "val AppPromptOptions = OpenUIPromptOptions()", "p.OptionsKt.AppPromptOptions"),
        )) {
            val run = withPromptOptions(name, options)
            assertEquals(emptyList(), run.errors, options)
            assertEquals("p.AppLibraryKt.AppLibrary\n", run.generated["exported-library.txt"], options)
            assertEquals("$reference\n", run.generated["exported-prompt-options.txt"], options)
        }
        // Another package, in a file with its own JVM class name.
        val renamed = process(
            mapOf("src/p/AppLibrary.kt" to libraryFile,
                "src/q/Prompts.kt" to "@file:JvmName(\"Prompts\")\npackage q\n\nval AppPromptOptions = com.openui.compose.OpenUIPromptOptions()"),
            mapOf("openui.library" to "AppLibrary", "openui.promptOptions" to "AppPromptOptions"),
        )
        assertEquals(emptyList(), renamed.errors)
        assertEquals("q.Prompts.AppPromptOptions\n", renamed.generated["exported-prompt-options.txt"])
    }

    @Test
    fun eachPromptOptionsMistakeIsABuildErrorNamingTheFix() {
        fun error(name: String, options: String, extra: Map<String, String> = emptyMap()): String {
            val run = withPromptOptions(name, options, extra)
            assertEquals(null, run.generated["exported-prompt-options.txt"], options)
            // KSP stops generating after an error, so the library's generated types are then missing too.
            val openui = run.errors.map { it.second }.filter { it.startsWith("OpenUI:") }
            assertEquals(1, openui.size, run.errors.toString())
            return openui.single()
        }
        val wrong = error("AppPromptOptions", "val AppPromptOptions = listOf(\"Be brief.\")")
        assertTrue("which is a `kotlin.collections.List`, not an OpenUIPromptOptions" in wrong, wrong)
        val function = error("AppPromptOptions", "fun AppPromptOptions() = OpenUIPromptOptions()")
        assertTrue("names the function `AppPromptOptions`; declare a `val AppPromptOptions" in function, function)
        val private = error("AppPromptOptions", "private val AppPromptOptions = OpenUIPromptOptions()")
        assertTrue("which is private" in private && "make it internal or public" in private, private)
        val internalMember = error("Orders", "object Prompts { internal val Orders = OpenUIPromptOptions() }")
        assertTrue("an internal `val` of an object; make it public" in internalMember, internalMember)
        val dependency = error("com.openui.compose.LocalOpenUITextStyle", "val Other = OpenUIPromptOptions()")
        assertTrue("which is a `androidx.compose.runtime.ProvidableCompositionLocal`, not an OpenUIPromptOptions" in dependency, dependency)
        val field = error("AppPromptOptions", "@JvmField val AppPromptOptions = OpenUIPromptOptions()")
        assertTrue("which has @JvmField" in field && "remove the annotation" in field, field)
        val getter = error("AppPromptOptions", "@get:JvmName(\"options\") val AppPromptOptions = OpenUIPromptOptions()")
        assertTrue("which has @get:JvmName" in getter, getter)
        val twice = error("Orders", "object A { val Orders = OpenUIPromptOptions() }\nobject B { val Orders = OpenUIPromptOptions() }")
        assertTrue("names 2 declarations (`p.A.Orders`, `p.B.Orders`); give the full name of one" in twice, twice)
        val notPublic = error("com.openui.ksp.fixtures.CompiledInternalPromptOptions", "val Other = OpenUIPromptOptions()")
        assertTrue("which is not public" in notPublic, notPublic)
        for (companion in listOf("com.openui.ksp.fixtures.CompiledHolder.Companion.Options", "com.openui.ksp.fixtures.CompiledHolder.Options")) {
            val run = withPromptOptions(companion, "val Other = OpenUIPromptOptions()")
            // Either an error naming the fix, or not found (a warning): never a reference the export cannot read.
            assertEquals(null, run.generated["exported-prompt-options.txt"], companion)
            assertTrue(run.errors.any { "not top-level or in a top-level object" in it.second } || run.warnings.any { "no dependency has a public one" in it }, companion + run.errors + run.warnings)
        }
        val dependencyField = error("com.openui.ksp.fixtures.CompiledFieldPromptOptions", "val Other = OpenUIPromptOptions()")
        assertTrue("which has @JvmField" in dependencyField, dependencyField)
        val noLibrary = process(mapOf("src/p/Options.kt" to "package p\n\nval AppPromptOptions = com.openui.compose.OpenUIPromptOptions()"),
            mapOf("openui.promptOptions" to "AppPromptOptions"))
        assertTrue(noLibrary.errors.single().second.contains("needs the library they go with"), noLibrary.errors.toString())
    }

    @Test
    fun aDependencysPromptOptionsAreNamedInFull() {
        for ((name, reference) in listOf(
            "com.openui.ksp.fixtures.CompiledPromptOptions" to "com.openui.ksp.fixtures.CompiledKt.CompiledPromptOptions",
            "com.openui.ksp.fixtures.CompiledLazyPromptOptions" to "com.openui.ksp.fixtures.CompiledKt.CompiledLazyPromptOptions",
            "com.openui.ksp.fixtures.CompiledPrompts.Orders" to "com.openui.ksp.fixtures.CompiledPrompts.Orders",
        )) {
            val run = withPromptOptions(name, "val Other = OpenUIPromptOptions()")
            assertEquals(emptyList(), run.errors, name)
            assertEquals("$reference\n", run.generated["exported-prompt-options.txt"], name)
        }
    }

    @Test
    fun theRightTypeWinsOverASameNamedDeclaration() {
        val run = withPromptOptions("Orders", "object Routes { const val Orders = \"orders\" }\nfun Orders() = 1\nobject Prompts { val Orders = OpenUIPromptOptions() }")
        assertEquals(emptyList(), run.errors)
        assertEquals("p.Prompts.Orders\n", run.generated["exported-prompt-options.txt"])
        val full = withPromptOptions("p.B.Orders", "object A { val Orders = OpenUIPromptOptions() }\nobject B { val Orders = OpenUIPromptOptions() }")
        assertEquals(emptyList(), full.errors)
        assertEquals("p.B.Orders\n", full.generated["exported-prompt-options.txt"])
    }

    @Test
    fun promptOptionsWhoseTypeNeedsGeneratedCodeAreWrittenAtTheEnd() {
        // The type is inferred from a call on the generated AppOpenUI: unresolved in the first round.
        val late = "val Orders = AppOpenUI.let { OpenUIPromptOptions() }"
        val run = withPromptOptions("Orders", late)
        assertEquals(emptyList(), run.errors)
        assertEquals("p.OptionsKt.Orders\n", run.generated["exported-prompt-options.txt"])
        // They still win over a same-named constant or function, and two are still ambiguous.
        val named = withPromptOptions("Orders", "object Routes { const val Orders = \"orders\" }\nfun Orders() = 1\nobject Prompts { $late }")
        assertEquals(emptyList(), named.errors)
        assertEquals("p.Prompts.Orders\n", named.generated["exported-prompt-options.txt"])
        val twice = withPromptOptions("Orders", "object A { $late }\nobject B { $late }").errors.map { it.second }.filter { it.startsWith("OpenUI:") }
        assertTrue(twice.size == 1 && "names 2 declarations" in twice[0], twice.toString())
    }

    @Test
    fun aNameFoundNowhereIsAWarningAsForTheLibrary() {
        // Another variant's source set may declare them (src/debug); openuiExportSpec fails for the variant it exports.
        for ((name, text) in listOf(
            "AppPromptOptions" to "this compilation has no `val AppPromptOptions: OpenUIPromptOptions`",
            "com.example.Nope" to "and no dependency has a public one of that name",
        )) {
            val run = withPromptOptions(name, "val Other = OpenUIPromptOptions()")
            assertEquals(emptyList(), run.errors, name)
            assertEquals(null, run.generated["exported-prompt-options.txt"], name)
            assertTrue(run.warnings.any { text in it && "openuiExportSpec will fail for this variant" in it }, run.warnings.toString())
        }
    }

    @Test
    fun aTestCompilationWithoutThePromptOptionsIsNoError() {
        val run = withPromptOptions("AppPromptOptions", "val Other = OpenUIPromptOptions()", mapOf("openui.compilation" to "test"))
        assertEquals(emptyList(), run.errors)
        assertTrue(run.warnings.none { "promptOptions" in it }, run.warnings.toString())
        assertEquals(null, run.generated["exported-prompt-options.txt"])
    }

    @Test
    fun anExportedLibraryWhoseTypeNeedsTheModuleObjectIsWrittenAtTheEnd() {
        // The val's type is inferred from a call on the generated AppOpenUI, so it resolves only after the
        // first round; its declaration is no longer valid in finish() (KSP2: "PSI has changed since creation").
        for (library in listOf(
            "OpenUILibrary(AppOpenUI, root = CardComponent)",
            "OpenUILibrary(root = CardComponent, components = listOf(CardComponent)).extend(AppOpenUI)",
        )) {
            val run = process("""
                package e

                import androidx.compose.runtime.Composable
                import com.openui.annotations.OpenUIComponent
                import com.openui.compose.OpenUILibrary

                @OpenUIComponent @Composable fun Card(title: String) {}

                val AppLibrary = $library
            """, mapOf("openui.library" to "AppLibrary", "openui.moduleName" to "App"))
            assertEquals(emptyList(), run.errors, library)
            assertEquals("e.InputKt.AppLibrary\n", run.generated["exported-library.txt"], library)
        }
    }

    @Test
    fun everyParameterOpenUICannotFillIsAnErrorNamingTheFix() {
        val run = process("""
            package r

            import androidx.compose.runtime.Composable
            import androidx.compose.ui.Modifier
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIFunction
            import com.openui.annotations.OpenUITool
            import com.openui.compose.OpenUIActionPlan
            import com.openui.lang.OpenUIActionPlanValue
            import com.openui.compose.OpenUIBinding
            import com.openui.compose.OpenUIChild

            class ViewModel
            data class Obj(val a: String)

            @OpenUIComponent @Composable fun A(pair: Pair<String, Int>) {}
            @OpenUIComponent @Composable fun B(title: String, content: @Composable () -> Unit) {}
            @OpenUIComponent @Composable fun C(onTap: (() -> Unit)? = null) {}
            @OpenUIComponent @Composable fun D(onPick: ((String) -> Unit)? = null) {}
            @OpenUIComponent @Composable fun E(value: Int, onValueChange: ((Int) -> Unit)?) {}
            @OpenUIComponent @Composable fun F(vm: ViewModel) {}
            @OpenUIComponent @Composable fun G(onTap: OpenUIActionPlan) {}
            @OpenUIComponent @Composable fun H(plan: OpenUIActionPlanValue? = null) {}
            @OpenUIComponent @Composable fun I(kids: List<List<OpenUIChild>>) {}
            @OpenUIComponent @Composable fun J(value: OpenUIBinding<Obj>) {}
            @OpenUIComponent @Composable fun K(value: OpenUIBinding<String>? = null) {}
            @OpenUIComponent @Composable fun M(value: OpenUIBinding<String?> = OpenUIBinding.preview(null)) {}
            @OpenUIComponent @Composable fun L(modifier: Modifier = Modifier, label: String) {}
            @OpenUIFunction fun count(x: Double): Double = x
            @OpenUIFunction fun nothing(x: Double) {}
            @OpenUITool data class NoResult(val q: String)
        """)
        val messages = run.errors.map { it.second }
        fun has(s: String) = assertTrue(messages.any { s in it }, "no error with `$s` in\n${messages.joinToString("\n")}")
        has("`Pair` is not supported: use a data class")
        has("parameter `content`: a `@Composable` lambda is not a prop; for children of any component type take `content: OpenUIChildren`")
        has("parameter `onTap`: a lambda is not a prop (plain lambdas are never actions); take an action as `onTap: OpenUIActionPlan? = null`")
        has("parameter `onPick`: a lambda is not a prop")
        has("parameter `onValueChange`: a lambda is not a prop")
        has("A class is not a prop type")
        has("belongs in the body (`viewModel()`) or a CompositionLocal")
        has("declare it `onTap: OpenUIActionPlan? = null`")
        has("take an action as `plan: OpenUIActionPlan? = null`")
        has("For children of any component type take `OpenUIChildren`.")
        has("a binding holds a string, number, boolean, enum, list, map, a union of values or OpenUIValue")
        has("parameter `value`: a binding is never null; an optional one has a nullable value type: `value: OpenUIBinding<String?>`")
        has("parameter `value`: a binding takes no default (OpenUI always passes one)")
        has("is called `@Count`, which is a built-in")
        has("returns a value")
        has("declares its result: `NoResult(...) : OpenUITool.Returns<R>`")
        assertEquals(15, run.errors.size, messages.joinToString("\n"))
        // `modifier` is skipped wherever it is; L is accepted.
        assertTrue("LOpenUIComponent.kt" in run.generated, run.generated.keys.toString())
    }

    @Test
    fun aComponentClassCarriesTheSpecNameAndOneFromElsewhereIsReadByIt() {
        val run = process("""
            package n

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIComponentName
            import com.openui.compose.OpenUIChild

            @com.openui.annotations.OpenUIName("Tile") @OpenUIComponent @Composable fun CardView(title: String) {}

            // As another module's processor writes it: the class name says nothing about the spec name.
            @OpenUIComponentName("Card") class ElsewhereComponent {
                companion object { fun of(parent: com.openui.compose.OpenUIComponentContext, child: OpenUIChild): ElsewhereComponent? = null }
            }

            @OpenUIComponent @Composable fun Shelf(tile: CardViewComponent, other: ElsewhereComponent) {}
        """)
        assertEquals(emptyList(), run.errors)
        val cls = run.generated.getValue("CardViewComponent.kt")
        assertTrue("@com.openui.annotations.OpenUIComponentName(\"Tile\")" in cls && "name = \"Tile\"," in cls, cls)
        val shelf = run.generated.getValue("ShelfOpenUIComponent.kt")
        assertTrue("OpenUIProp.of(\"tile\", OpenUIPropType.Component(listOf(\"Tile\")), required = true)" in shelf, shelf)
        assertTrue("OpenUIProp.of(\"other\", OpenUIPropType.Component(listOf(\"Card\")), required = true)" in shelf, shelf)
        assertTrue("if (__openui_c.typeName == \"Card\") n.ElsewhereComponent.of(__openui_ctx, __openui_c) else __openui_ctx.wrongChild(\"other\", __openui_c)" in shelf, shelf)
    }

    @Test
    fun unionsTakeDataClassCasesAndOtherUnionsFlattenedInOrder() {
        val run = process("""
            package u

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            sealed interface Inner {
                @JvmInline value class Num(val v: Double) : Inner
                @JvmInline value class Flag(val v: Boolean) : Inner
            }
            sealed interface TripItem {
                @JvmInline value class Flight(val card: FlightCardComponent) : TripItem
                @JvmInline value class Note(val text: String) : TripItem
                data class Price(val amount: Double, val currency: String) : TripItem
                @JvmInline value class More(val inner: Inner) : TripItem
            }
            @OpenUIComponent @Composable fun FlightCard(from: String) {}
            @OpenUIComponent @Composable fun TripCard(title: String, items: List<TripItem>) {}
        """)
        assertEquals(emptyList(), run.errors)
        val trip = run.generated.getValue("TripCardOpenUIComponent.kt")
        assertTrue(("OpenUIProp.of(\"items\", OpenUIPropType.ArrayOf(OpenUIPropType.Union(listOf(OpenUIPropType.Component(listOf(\"FlightCard\")), OpenUIPropType.Text, " +
            "OpenUIPropType.ObjectOf(listOf(OpenUIProp.of(\"amount\", OpenUIPropType.Number, required = true), OpenUIProp.of(\"currency\", OpenUIPropType.Text, required = true))), " +
            "OpenUIPropType.Number, OpenUIPropType.Bool))), required = true)") in trip, trip)
        // Components take the slot's children in order; values are read from the value.
        assertTrue("\"FlightCard\" -> u.FlightCardComponent.of(__openui_ctx, ch)?.let { u.TripItem.Flight(it) }" in trip, trip)
        assertTrue("?.let { return it }" in trip, "a data class case is read as itself:\n$trip")
        assertTrue("?.let { return u.TripItem.More(it) }" in trip, "a nested union is read and wrapped:\n$trip")
        val dup = process("""
            package u

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            sealed interface Inner { @JvmInline value class S(val v: String) : Inner }
            sealed interface Outer {
                @JvmInline value class T(val v: String) : Outer
                @JvmInline value class I(val v: Inner) : Outer
            }
            @OpenUIComponent @Composable fun A(o: Outer) {}
        """)
        assertTrue(dup.errors.any { "two cases hold the same type `kotlin.String` (nested unions included)" in it.second }, dup.errors.toString())
        val outside = process("""
            package u

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            sealed interface Body
            @JvmInline value class Text(val v: String) : Body
            @OpenUIComponent @Composable fun A(body: Body) {}
        """)
        assertTrue(outside.errors.any { "case `Text` must be declared inside `sealed interface Body { ... }`" in it.second }, outside.errors.toString())
    }

    @Test
    fun componentsInObjectFieldsAndNestedLists() {
        val run = process("""
            package c

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            sealed interface Price {
                @JvmInline value class Bold(val v: BoldTextComponent) : Price
                @JvmInline value class Struck(val v: StruckComponent) : Price
            }
            data class Footer(val price: Price? = null, val button: ButtonComponent? = null)
            @OpenUIComponent @Composable fun BoldText(text: String) {}
            @OpenUIComponent @Composable fun Struck(text: String) {}
            @OpenUIComponent @Composable fun Button(label: String) {}
            @OpenUIComponent @Composable fun Card(footer: Footer, grid: List<List<ButtonComponent>>, rows: List<List<Price>>? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val card = run.generated.getValue("CardOpenUIComponent.kt")
        // react-ui CompositeCardItem: `footer: {price?: BoldText | Struck, button?: Button}`.
        assertTrue(("OpenUIProp.of(\"footer\", OpenUIPropType.ObjectOf(listOf(OpenUIProp.of(\"price\", OpenUIPropType.Component(listOf(\"BoldText\", \"Struck\"))), " +
            "OpenUIProp.of(\"button\", OpenUIPropType.Component(listOf(\"Button\"))))), required = true)") in card, card)
        assertTrue("p + \".button\"" in card && "p + \".price\"" in card, "object fields read their components at `footer.x`:\n$card")
        assertTrue("OpenUIProp.of(\"grid\", OpenUIPropType.ArrayOf(OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf(\"Button\")))), required = true)" in card, card)
        assertTrue("OpenUIChildCursor(__openui_ctx.childrenOf(\"grid\"), \"grid\")" in card, card)
        val bad = process("""
            package c

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            data class Row(val button: ButtonComponent)
            data class Holder(val buttons: Map<String, ButtonComponent>)
            @OpenUIComponent @Composable fun Button(label: String) {}
            @OpenUIComponent @Composable fun Card(rows: List<Row>) {}
        """)
        assertTrue(bad.errors.any { "A component or model is not supported here" in it.second }, bad.errors.toString())
    }

    @Test
    fun immutableCollections() {
        val run = process("""
            package s

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import kotlinx.collections.immutable.ImmutableList
            import kotlinx.collections.immutable.ImmutableMap

            data class Col(val key: String)
            @OpenUIComponent @Composable fun A(tags: ImmutableList<String>, cols: ImmutableList<Col>? = null, meta: ImmutableMap<String, Double>, kids: ImmutableList<AComponent>? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val a = run.generated.getValue("AOpenUIComponent.kt")
        assertTrue("OpenUIProp.of(\"tags\", OpenUIPropType.ArrayOf(OpenUIPropType.Text), required = true)" in a, a)
        assertTrue("kotlinx.collections.immutable.persistentListOf<kotlin.String>().addAll(l)" in a, a)
        assertTrue("kotlinx.collections.immutable.persistentMapOf<kotlin.String, kotlin.Double>().putAll(m)" in a, a)
        assertTrue("kotlinx.collections.immutable.persistentListOf<s.AComponent>().addAll(" in a, a)
        // No stability configuration is written: strong skipping compares the equal values these props get.
        assertTrue(run.generated.keys.none { it.endsWith(".conf") }, run.generated.keys.toString())
    }

    @Test
    fun aDefaultOfACompiledClassIsNeededOnlyWhereOpenUIReadsTheClass() {
        // CompiledFlight comes from another module (test fixtures on the class path): its default cannot be read.
        val ok = process("""
            package k

            import com.openui.annotations.OpenUITool
            import com.openui.ksp.fixtures.CompiledFlight

            /** Finds flights. */
            @OpenUITool data class FindFlights(val from: String) : OpenUITool.Returns<List<CompiledFlight>>
        """)
        assertEquals(emptyList(), ok.errors, "a tool result is only written: its fields' defaults are not needed")
        assertTrue("OpenUIProp.of(\"cabin\", OpenUIPropType.Text, required = true)" in ok.generated.getValue("FindFlightsOpenUITool.kt"))
        val prop = process("""
            package k

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.ksp.fixtures.CompiledFlight
            import com.openui.ksp.fixtures.CompiledLevel

            @OpenUIComponent @Composable fun Card(flight: CompiledFlight) {}
            @OpenUIComponent @Composable fun Meter(level: CompiledLevel) {}
        """)
        val messages = prop.errors.map { it.second }
        assertEquals(2, messages.size, messages.joinToString("\n"))
        assertTrue(messages.any { "object `CompiledFlight` parameter `cabin` has a default, and OpenUI cannot read it: the class is compiled" in it &&
            "Declare the class in this module, or remove the default" in it }, messages.joinToString("\n"))
        assertTrue(messages.any { "Int enum `CompiledLevel` is compiled" in it }, messages.joinToString("\n"))
        assertTrue(messages.none { "non-constant" in it || "an OpenUI default is a constant" in it }, "not the constant-default error:\n" + messages.joinToString("\n"))
        // Reported where the type is used (this file), not at the compiled class.
        assertTrue(prop.errors.all { it.first > 0 }, prop.errors.toString())
    }

    @Test
    fun aUnionCaseHoldingAnObjectOfComponentsNamesTheFix() {
        val run = process("""
            package u

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            data class Pair2(val a: ButtonComponent, val b: String)
            sealed interface Many { @JvmInline value class Buttons(val v: List<ButtonComponent>) : Many }
            sealed interface Boxed { @JvmInline value class P(val v: Pair2) : Boxed }
            @OpenUIComponent @Composable fun Button(label: String) {}
            @OpenUIComponent @Composable fun A(m: Many) {}
            @OpenUIComponent @Composable fun B(b: Boxed) {}
        """)
        val messages = run.errors.map { it.second }
        // A children list is a union case (`string | Button[]`); an object holding components is not.
        assertTrue(messages.none { "`Buttons`" in it }, messages.joinToString("\n"))
        assertTrue(messages.any { "case `P` cannot hold an object with components" in it }, messages.joinToString("\n"))
        assertTrue(messages.none { "A component or model is not supported here" in it }, messages.joinToString("\n"))
    }

    @Test
    fun aRequiredPropWithoutAValueHoldsTheDrawNotTheParentsList() {
        val run = process("""
            package r

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            @OpenUIComponent @Composable fun Button(label: String) {}
            @OpenUIComponent @Composable fun Bar(buttons: List<ButtonComponent>, extra: List<ButtonComponent>? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val bar = run.generated.getValue("BarOpenUIComponent.kt")
        assertTrue("if (__openui_ctx.value(\"buttons\").isNull) { __openui_ctx.markPending() }" in bar, bar)
        assertTrue("if (__openui_ctx.value(\"extra\").isNull) { __openui_ctx.markPending() }" !in bar, "an optional list does not hold:\n$bar")
        // Its own draw shares the read its parent's handle uses: once per change.
        assertTrue("val __openui_it = BarComponent.__openui_decoder.drawn(__openui_ctx) ?: run { __openui_ctx.drawsNothing(); return }" in bar, bar)
        // A required string without a value reads "" and holds the draw; one of a type without an empty value cannot be read.
        val label = run.generated.getValue("ButtonOpenUIComponent.kt")
        assertTrue("?.let { __openui_v -> (__openui_v.stringOrNull() ?: if (__openui_v.numberOrNull() != null || __openui_v.boolOrNull() != null) __openui_v.toJsString() else null) } ?: run { __openui_ctx.markPending(); \"\" }" in label, label)
    }

    private val kinds = """
        package m

        import androidx.compose.runtime.Composable
        import com.openui.annotations.OpenUIAction
        import com.openui.annotations.OpenUIComponent
        import com.openui.annotations.OpenUIModel
        import com.openui.compose.OpenUIChildren

        /** One data series. */
        @OpenUIModel data class Series(val name: String, val values: List<Double>)

        /** A tab. */
        @OpenUIModel data class TabItem(val label: String, val content: OpenUIChildren)

        /** An inline object: no annotation. */
        data class ImageRef(val src: String, val alt: String? = null)

        sealed interface CardChild {
            @JvmInline value class Text(val v: TextContentComponent) : CardChild
            @JvmInline value class Chart(val v: LineChartComponent) : CardChild
        }
        sealed interface Mixed {
            @JvmInline value class Text(val v: TextContentComponent) : Mixed
            @JvmInline value class Note(val v: String) : Mixed
        }

        /** Text. */
        @OpenUIComponent @Composable fun TextContent(text: String) {}
        /** A line chart. */
        @OpenUIComponent @Composable fun LineChart(labels: List<String>, series: List<Series>) {}
        /** Tabs. */
        @OpenUIComponent @Composable fun Tabs(items: List<TabItem>) {}
        /** A card. */
        @OpenUIComponent @Composable fun Card(children: List<CardChild>, extra: List<Mixed>? = null, image: ImageRef? = null) {}
        /** Copies. */
        @OpenUIAction data class Copy(val text: String)
    """

    @Test
    fun modelsAreListedLikeComponentsAndReadAsTheirDataClass() {
        val run = process(kinds)
        assertEquals(emptyList(), run.errors)
        val series = run.generated.getValue("SeriesOpenUIModel.kt")
        for (x in listOf(
            "public object SeriesModel : OpenUIComponentDefinition(",
            "name = \"Series\",", "description = \"One data series.\",", "model = true,",
            "OpenUIProp.of(\"values\", OpenUIPropType.ArrayOf(OpenUIPropType.Number), required = true)",
            "public fun of(parent: OpenUIComponentContext, child: OpenUIChild): m.Series? = parent.contextOf(child)?.let { __openui_Series_read(it) }",
            "return m.Series(name = name, values = values)",
        )) assertTrue(x in series, "missing `$x` in\n$series")
        // A model holds children like a component.
        assertTrue("OpenUIProp.of(\"content\", OpenUIPropType.ArrayOf(OpenUIPropType.AnyValue), required = true)" in run.generated.getValue("TabItemOpenUIModel.kt"))
        val chart = run.generated.getValue("LineChartOpenUIComponent.kt")
        // Prompt: `series: Series[]`, as react-lang prints a ref to a component.
        assertTrue("OpenUIProp.of(\"series\", OpenUIPropType.ArrayOf(OpenUIPropType.Component(listOf(\"Series\"))), required = true)" in chart, chart)
        assertTrue("if (ch.typeName == \"Series\") m.SeriesModel.of(__openui_ctx, ch) else k.wrong(__openui_ctx, ch)" in chart, chart)
        assertTrue("public val series: List<Series> get()" in run.generated.getValue("LineChartComponent.kt"))
        // A plain data class stays an inline object.
        val card = run.generated.getValue("CardOpenUIComponent.kt")
        assertTrue("OpenUIProp.of(\"image\", OpenUIPropType.ObjectOf(listOf(OpenUIProp.of(\"src\", OpenUIPropType.Text, required = true), OpenUIProp.of(\"alt\", OpenUIPropType.Text))))" in card, card)
    }

    @Test
    fun aUnionOfComponentsDrawsWithInvoke() {
        val run = process(kinds)
        assertEquals(emptyList(), run.errors)
        val invoke = run.generated.getValue("CardChildOpenUIInvoke.kt")
        assertTrue("public operator fun m.CardChild.invoke(modifier: androidx.compose.ui.Modifier = androidx.compose.ui.Modifier) {" in invoke, invoke)
        assertTrue("when (this) { is m.CardChild.Text -> this.v(modifier); is m.CardChild.Chart -> this.v(modifier) }" in invoke, invoke)
        // A union with a value case is drawn with `when`.
        assertTrue("MixedOpenUIInvoke.kt" !in run.generated, run.generated.keys.toString())
    }

    @Test
    fun theModuleObjectListsEverythingInSourceOrder() {
        val run = process(kinds, mapOf("openui.moduleName" to "App"))
        assertEquals(emptyList(), run.errors)
        val module = run.generated.getValue("AppOpenUI.kt")
        assertTrue("package m\n" in module, module)
        assertTrue(("public object AppOpenUI : com.openui.compose.OpenUIModule(\n    components = listOf(\n        m.SeriesModel,\n        m.TabItemModel,\n" +
            "        m.TextContentComponent,\n        m.LineChartComponent,\n        m.TabsComponent,\n        m.CardComponent,\n    ),\n") in module, module)
        assertTrue("    actions = listOf(\n        m.CopyAction,\n    )," in module, module)
        // Without the option (no com.openui plugin) there is none.
        assertTrue(process(kinds).generated.keys.none { it.endsWith("OpenUI.kt") })
    }

    @Test
    fun theModuleObjectsNameComesFromTheCompilationNotTheSourceFolders() {
        val card = """
            package m

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            @OpenUIComponent @Composable fun Card(title: String) {}
        """
        val note = """
            package m

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            @OpenUIComponent @Composable fun Note(text: String) {}
        """
        // An Android debug variant of a flavor: its files in src/debug, src/paid and src/main. Whichever
        // folder comes first, a main compilation's object is AppOpenUI.
        for (first in listOf("debug", "paid", "main")) {
            val sources = linkedMapOf("src/$first/kotlin/A.kt" to card, "src/${if (first == "main") "debug" else "main"}/kotlin/B.kt" to note)
            for (options in listOf(mapOf("openui.moduleName" to "App"), mapOf("openui.moduleName" to "App", "openui.compilation" to "main"))) {
                val run = process(sources, options)
                assertEquals(emptyList(), run.errors)
                assertEquals(listOf("AppOpenUI.kt"), run.generated.keys.filter { it.endsWith("OpenUI.kt") }, "$first $options")
            }
        }
        // A test compilation (the plugin passes the kind of the KSP task's compilation), wherever its files are.
        for ((kind, name) in listOf("test" to "AppTestOpenUI.kt", "androidTest" to "AppAndroidTestOpenUI.kt")) {
            val run = process(mapOf("src/testDebug/kotlin/A.kt" to card), mapOf("openui.moduleName" to "App", "openui.compilation" to kind))
            assertEquals(listOf(name), run.generated.keys.filter { it.endsWith("OpenUI.kt") })
        }
    }

    @Test
    fun everyUnionOfComponentsGetsInvokeUsedAsAPropOrNot() {
        val run = process(kinds + """
            /** Not a prop anywhere. */
            sealed interface Loose {
                @JvmInline value class Text(val v: TextContentComponent) : Loose
                @JvmInline value class Nested(val v: CardChild) : Loose
            }
            /** An app's own sealed type: not OpenUI's. */
            sealed interface UiState {
                data object Loading : UiState
                @JvmInline value class Failed(val message: String) : UiState
            }
        """)
        assertEquals(emptyList(), run.errors)
        val loose = run.generated.getValue("LooseOpenUIInvoke.kt")
        assertTrue("when (this) { is m.Loose.Text -> this.v(modifier); is m.Loose.Nested -> when (this.v) { is m.CardChild.Text -> this.v.v(modifier); is m.CardChild.Chart -> this.v.v(modifier) } }" in loose, loose)
        assertTrue("UiStateOpenUIInvoke.kt" !in run.generated, run.generated.keys.toString())
    }

    @Test
    fun aComponentFunctionOpenUICannotGenerateIsAnErrorNamingTheCause() {
        val run = process("""
            package c

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent

            @OpenUIComponent @Composable private fun Hidden(title: String) {}
            @OpenUIComponent fun Plain(title: String) {}
            @OpenUIComponent @Composable fun <T> Generic(title: T) {}
            @OpenUIComponent @Composable fun String.Extension(title: String) {}
            object Holder { @OpenUIComponent @Composable fun Nested(title: String) {} }
            @OpenUIComponent @Composable fun Fine(title: String) {}
        """)
        val messages = run.errors.map { it.second }
        for (x in listOf("component function `Hidden` is private", "`Plain` must also be @Composable", "`Generic` cannot be generic or an extension function",
            "`Extension` cannot be generic or an extension function", "`Nested` must be a top-level function"))
            assertEquals(1, messages.count { x in it }, "one error with `$x` in\n${messages.joinToString("\n")}")
        assertEquals(5, messages.size, messages.joinToString("\n"))
        assertEquals(listOf("FineComponent.kt", "FineOpenUIComponent.kt"), run.generated.keys.filter { it.endsWith(".kt") }.sorted())
    }

    @Test
    fun openUINameNamesEachPlacementAndChecksItsNames() {
        val run = process("""
            package n

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIName

            @OpenUIName("Color") enum class Color { red, @OpenUIName("dark-green") darkGreen }
            @OpenUIName("Point") data class Point(val x: Double)
            @OpenUIName("Text") @OpenUIComponent @Composable fun OIUText(@OpenUIName("in") inside: String, color: Color? = null, at: Point? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val text = run.generated.getValue("OIUTextOpenUIComponent.kt")
        for (x in listOf(
            "OpenUIProp.of(\"in\", OpenUIPropType.Text, required = true)",
            "val inside = __openui_ctx.value(\"in\")",
            "OpenUIProp.of(\"color\", OpenUIPropType.Named(\"Color\", OpenUIPropType.Choice(listOf(\"red\", \"dark-green\"))))",
            "\"dark-green\" -> n.Color.darkGreen",
            "OpenUIPropType.Named(\"Point\", OpenUIPropType.ObjectOf(",
        )) assertTrue(x in text, "missing `$x` in\n$text")
        assertTrue("name = \"Text\"," in run.generated.getValue("OIUTextComponent.kt"))

        val bad = process("""
            package b

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIName

            @OpenUIName("two words") @OpenUIComponent @Composable fun A(x: String) {}
            @OpenUIComponent @Composable fun B(@OpenUIName("x") a: String, @OpenUIName("x") b: String) {}
            enum class E { @OpenUIName("v") a, @OpenUIName("v") b }
            @OpenUIComponent @Composable fun C(e: E) {}
            @OpenUIName("D") data class Clash(val a: String)
            @OpenUIComponent @Composable fun D(c: Clash) {}
            @OpenUIName("") @OpenUIComponent @Composable fun F(x: String) {}
        """)
        val messages = bad.errors.map { it.second }
        fun has(x: String) = assertTrue(messages.any { x in it }, "no error with `$x` in\n${messages.joinToString("\n")}")
        has("@OpenUIName(\"two words\") on component `A`: a name is an identifier")
        has("two props are called \"x\"")
        has("enum `E` has two entries with the same value")
        has("@OpenUIName(\"\") on component `F`")
        assertTrue(messages.any { "\"D\"" in it }, "a type name taken by a component:\n${messages.joinToString("\n")}")
    }

    @Test
    fun modelMistakesNameTheFix() {
        val run = process("""
            package e

            import com.openui.annotations.OpenUIModel

            @OpenUIModel class Plain(val a: String)
            @OpenUIModel data class Generic<T>(val a: T)
            @OpenUIModel private data class Hidden(val a: String)
            @OpenUIModel data class Lambda(val f: () -> Unit)
            @OpenUIModel data class Bound(val label: String, val value: com.openui.compose.OpenUIBinding<String?>, val onTap: com.openui.compose.OpenUIActionPlan? = null)
        """)
        val messages = run.errors.map { it.second }
        fun has(x: String) = assertTrue(messages.any { x in it }, "no error with `$x` in\n${messages.joinToString("\n")}")
        has("@OpenUIModel goes on a data class")
        has("@OpenUIModel class `Generic` cannot be generic")
        has("@OpenUIModel class `Hidden` is private")
        has("model `Lambda` parameter `f`: a lambda is not a prop")
        // Actions, yes; bindings, never.
        has("model `Bound` parameter `value`: a model holds data its parent reads, never a two-way value")
        assertTrue(messages.none { "`onTap`" in it }, messages.joinToString("\n"))
    }

    @Test
    fun aOneCaseUnionIsItsCasesTypeAndARequiredUnionBindingReadsItsFirstScalarCase() {
        val run = process("""
            package o

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIName
            import com.openui.compose.OpenUIBinding
            import com.openui.compose.OpenUIRules
            import com.openui.lang.OpenUIValue

            @OpenUIName("Node") sealed interface Node { @JvmInline value class Any(val v: OpenUIValue) : Node }
            @OpenUIName("Color") sealed interface Color { @JvmInline value class V(val v: String) : Color }
            @OpenUIName("Rules") typealias Rules = OpenUIRules
            sealed interface Slot {
                @JvmInline value class Text(val v: String) : Slot
                @JvmInline value class Nodes(val v: List<Node>) : Slot
            }
            sealed interface StringOrNumber {
                @JvmInline value class S(val v: String) : StringOrNumber
                @JvmInline value class N(val v: Double) : StringOrNumber
            }
            @OpenUIComponent @Composable fun Box(children: List<Node>, text: Slot, color: Color? = null) {}
            @OpenUIComponent @Composable fun Input(value: OpenUIBinding<StringOrNumber>, rules: Rules? = null) {}
        """)
        assertEquals(emptyList(), run.errors)
        val box = run.generated.getValue("BoxOpenUIComponent.kt")
        assertTrue("OpenUIProp.of(\"children\", OpenUIPropType.ArrayOf(OpenUIPropType.Named(\"Node\", OpenUIPropType.AnyValue)), required = true)" in box, box)
        assertTrue("OpenUIProp.of(\"text\", OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.ArrayOf(OpenUIPropType.Named(\"Node\", OpenUIPropType.AnyValue)))), required = true)" in box, box)
        assertTrue("OpenUIProp.of(\"color\", OpenUIPropType.Named(\"Color\", OpenUIPropType.Text))" in box, box)
        assertTrue("?.let { return o.Color.V(it) }" in box, "the value is read into its case:\n$box")
        val input = run.generated.getValue("InputOpenUIComponent.kt")
        assertTrue("OpenUIProp.of(\"value\", OpenUIPropType.Union(listOf(OpenUIPropType.Text, OpenUIPropType.Number)), required = true, bindable = true)" in input, input)
        assertTrue("__openui_ctx.binding<o.StringOrNumber>(\"value\", o.StringOrNumber.S(\"\"), " in input, input)
        assertTrue("OpenUIProp.of(\"rules\", OpenUIPropType.Named(\"Rules\", OpenUIRules.type))" in input, input)
        assertTrue("val rules = OpenUIRules.of(" in input, input)
    }

    @Test
    fun unionAndAliasMistakesNameTheFix() {
        val run = process("""
            package f

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIName
            import com.openui.compose.OpenUIBinding
            import com.openui.compose.OpenUIChildren

            enum class Size { sm, lg }
            sealed interface Kids {
                @JvmInline value class Text(val v: String) : Kids
                @JvmInline value class All(val v: OpenUIChildren) : Kids
            }
            sealed interface Sized { @JvmInline value class S(val v: Size) : Sized; data class P(val px: Double) : Sized }
            @OpenUIName("Label") typealias Label = String
            @OpenUIComponent @Composable fun A(k: Kids) {}
            @OpenUIComponent @Composable fun B(value: OpenUIBinding<Sized>) {}
            @OpenUIComponent @Composable fun C(label: Label) {}
        """)
        val messages = run.errors.map { it.second }
        fun has(x: String) = assertTrue(messages.any { x in it }, "no error with `$x` in\n${messages.joinToString("\n")}")
        has("union `Kids` case `All`: a union case cannot hold `OpenUIChildren`. For a text or children (`string | Node[]`) hold a list")
        assertTrue(messages.none { "OpenUIChildren, OpenUIChild" in it }, "the fix is not listed as supported:\n${messages.joinToString("\n")}")
        has("a required union binding shows its first case holding a string, number, boolean or list while the variable has none, and `Sized` has no such case")
        has("@OpenUIName on typealias `Label`: a typealias is named only for `OpenUIRules`")
    }

    @Test
    fun aNestedEnumDefaultMayBeWrittenThroughItsOuterClass() {
        val run = process("""
            package f

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIFunction

            class Outer { enum class Mode { on, off } }
            @OpenUIComponent @Composable fun P(mode: Outer.Mode = Outer.Mode.off) {}
            @OpenUIFunction fun pick(mode: Outer.Mode = f.Outer.Mode.on): String = mode.name
        """)
        assertEquals(emptyList(), run.errors.map { it.second })
        assertTrue("\"off\"" in run.generated.getValue("POpenUIComponent.kt"), run.generated.getValue("POpenUIComponent.kt"))
    }

    @Test
    fun aFileOptInBeforeThePackageKeepsTheImportsOfTheGeneratedClass() {
        val run = process("""
            @file:OptIn(ExperimentalStdlibApi::class)
            @file:Suppress(
                "FunctionName", // class
                "UNUSED_PARAMETER",
            )

            package g

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIComponent
            import com.openui.compose.OpenUIChildren

            @OpenUIComponent @Composable fun Box(kids: OpenUIChildren) {}
        """)
        assertEquals(emptyList(), run.errors.map { it.second })
        val cls = run.generated.getValue("BoxComponent.kt")
        for (s in listOf("import androidx.compose.runtime.Composable\n", "import com.openui.annotations.OpenUIComponent\n", "import com.openui.compose.OpenUIChildren\n"))
            assertTrue(s in cls, "missing `$s` in\n$cls")
    }

    @Test
    fun aDeclarationNamedLikeAGeneratedValueIsReportedAtTheAnnotatedDeclaration() {
        val annotated = """
            package n

            import androidx.compose.runtime.Composable
            import com.openui.annotations.OpenUIAction
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIFunction
            import com.openui.annotations.OpenUIModel
            import com.openui.annotations.OpenUITool

            @OpenUIComponent @Composable fun Card(title: String) {}
            @OpenUIModel data class Series(val name: String)
            @OpenUIAction data class Copy(val text: String)
            @OpenUITool data class Search(val q: String) : OpenUITool.Returns<Unit>
            @OpenUIFunction fun formatPrice(v: Double): String = v.toString()
        """
        // The app's own declarations of those names, in the same package: a class, object or property
        // clashes with a generated class, object or `val` alike (Kotlin: conflicting declarations).
        val own = """
            package n

            class CardComponent
            val SeriesModel = 1
            class CopyAction
            val SearchTool = 2
            object FormatPriceFunction
        """
        val run = process(mapOf("src/n/A.kt" to annotated, "src/n/Own.kt" to own), emptyMap())
        fun taken(owner: String, simple: String, line: Int, rename: String) =
            "OpenUI: $owner generates `$simple`, which Own.kt:$line already declares in package `n`; rename that declaration or $rename."
        assertEquals(listOf(
            10 to taken("@OpenUIComponent `Card`", "CardComponent", 3, "`Card`"),
            11 to taken("@OpenUIModel `Series`", "SeriesModel", 4, "`Series`"),
            12 to taken("@OpenUIAction `Copy`", "CopyAction", 5, "`Copy`"),
            13 to taken("@OpenUITool `Search`", "SearchTool", 6, "`Search`"),
            14 to taken("@OpenUIFunction `formatPrice`", "FormatPriceFunction", 7, "`formatPrice`"),
        ), run.errors.sortedBy { it.first })
        assertTrue(run.generated.keys.none { it.startsWith("Card") || it.startsWith("Series") || it.startsWith("Copy") || it.startsWith("Search") || it.startsWith("FormatPrice") },
            run.generated.keys.toString())
    }

    @Test
    fun aComponentParameterNamedModifierIsTheCallersModifier() {
        val run = process("""
            package n

            import androidx.compose.runtime.Composable
            import androidx.compose.ui.Modifier
            import com.openui.annotations.OpenUIComponent

            @OpenUIComponent @Composable fun Badge(text: String, modifier: String = "") {}
            @OpenUIComponent @Composable fun Chip(text: String, modifier: Modifier? = null) {}
        """)
        assertEquals(listOf(7 to "OpenUI: `Badge` parameter `modifier`: a component's `modifier` is the caller's `Modifier` (`BadgeComponent` passes it on by that name); " +
            "rename this parameter or make it `modifier: Modifier`."), run.errors)
        assertTrue("ChipComponent.kt" in run.generated, run.generated.keys.toString())
    }

    /**
     * QA 66: a vararg parameter is rejected on the declaration, not left to fail inside the generated code (a data
     * class cannot take one: the compiler rejects it).
     */
    @Test
    fun aVarargParameterIsABuildErrorNamingTheList() {
        val run = process("""
            package v

            import androidx.compose.runtime.Composable
            import androidx.compose.ui.Modifier
            import com.openui.annotations.OpenUIComponent
            import com.openui.annotations.OpenUIFunction

            @OpenUIComponent @Composable fun Tags(vararg tags: String, modifier: Modifier = Modifier) {}
            @OpenUIFunction fun joinAll(vararg parts: String): String = parts.joinToString()
        """)
        val messages = run.errors.map { it.second }
        fun has(s: String) = assertTrue(messages.any { s in it }, "no error with `$s` in\n${messages.joinToString("\n")}")
        has("OpenUI: `Tags` parameter `tags`: a vararg parameter is not supported; take a list: `tags: List<String>`.")
        has("function `joinAll` parameter `parts`: a vararg parameter is not supported; take a list: `parts: List<String>`.")
        assertEquals(2, run.errors.size, messages.joinToString("\n"))
    }
}
