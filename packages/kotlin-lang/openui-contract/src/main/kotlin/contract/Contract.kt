// The generic driver of the DevX contract suite: runs one scenario of scenarios.json against the Kotlin
// renderer (OpenUIView in a desktop ImageComposeScene) the way scripts/capture.mjs ran it against
// react-lang, and compares the observations with react/<id>.json (PORTING.md sections 3 and 4).
package contract

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getAllSemanticsNodes
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import dev.openui.compose.OpenUIActionEvent
import dev.openui.compose.OpenUIArray
import dev.openui.compose.OpenUILibrary
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIToolNotFound
import dev.openui.compose.OpenUIToolProvider
import dev.openui.compose.OpenUIValue
import dev.openui.compose.OpenUIView
import dev.openui.compose.rememberOpenUIState
import dev.openui.lang.mergeStatements
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** One bucket's scenarios (generated, src/b*): scenario id to its typed library. */
interface ContractBucket {
    val libraries: Map<String, () -> OpenUILibrary>
}

/** The JUnit entry of one bucket: one dynamic test per scenario. A FAIL fails it; INTENDED-DIFF and N/A pass with their record. */
abstract class ContractSuite(private val bucket: ContractBucket) {
    @TestFactory
    fun scenarios(): List<DynamicTest> {
        if (Contract.dir == null) return listOf(DynamicTest.dynamicTest("contract dir missing") {
            assumeTrue(false, "OPENUI_CONTRACT_DIR (or -Dopenui.contractDir) does not name a contract folder with scenarios.json")
        })
        return bucket.libraries.map { (id, lib) -> DynamicTest.dynamicTest(id) { Contract.judge(id, lib) } }
    }
}

/** What the Kotlin side observed in one scenario. */
class Observed(val steps: List<StepObs>, val events: List<Ev>, val signatures: String?, val defsOrder: List<String>)
class StepObs(val label: String, val text: String, val nodes: List<Inst>, val result: String?)

object Contract {
    val dir: File? by lazy {
        val p = System.getProperty("openui.contractDir")?.takeIf { it.isNotEmpty() } ?: System.getenv("OPENUI_CONTRACT_DIR")
        p?.let(::File)?.takeIf { File(it, "scenarios.json").isFile }
    }
    private val resultsDir: File by lazy {
        File(System.getProperty("openui.contractResults") ?: "build/contract-results").also { it.mkdirs() }
    }
    val scenarios: Map<String, OpenUIObject> by lazy {
        val all = OpenUIValue.fromJson(File(dir, "scenarios.json").readText()) as OpenUIObject
        (all["scenarios"] as OpenUIArray).items.associate { (it as OpenUIObject)["id"]!!.stringOrNull()!! to it as OpenUIObject }
    }

    /** CATALOG.md "What react-lang 1.2 actually does that a port might not expect": the scenario ids it names. */
    val quirks: Set<String> by lazy {
        val cat = File(dir, "CATALOG.md").takeIf { it.isFile }?.readText() ?: return@lazy emptySet()
        val start = cat.indexOf("## What react-lang")
        val end = cat.indexOf("\n## ", start + 5)
        if (start < 0) return@lazy emptySet()
        Regex("`([a-z0-9]+(?:-[a-z0-9]+)+)`").findAll(cat.substring(start, end)).map { it.groupValues[1] }.filter { it in scenarios }.toSet()
    }

    /**
     * Scenarios where this renderer differs from react on purpose (the owner's verdicts on react's quirks,
     * FIX-ROUND-1.md): the native expectation is react's capture with exactly these diffs, and `differs`
     * says why ("differs from react on purpose: <verdict>"). Any other outcome, matching react included,
     * is a FAIL, so a pin cannot go stale. src/main/resources/intended-diffs.json.
     */
    class Intended(val differs: String, val diffs: List<String>)

    val intended: Map<String, Intended> by lazy {
        val text = Contract::class.java.getResourceAsStream("/intended-diffs.json")?.readBytes()?.decodeToString() ?: return@lazy emptyMap()
        val o = OpenUIValue.fromJson(text) as OpenUIObject
        o.keys.associateWith { id ->
            val e = o[id] as OpenUIObject
            Intended(e["differs"]!!.stringOrNull()!!, (e["diffs"] as OpenUIArray).items.map { it.stringOrNull()!! })
        }
    }

    /** The marker of a difference the comparison itself keeps on purpose (verdict f: one onStateUpdate per edit). */
    const val ON_PURPOSE = "differs from react on purpose: "

    /**
     * The verdict for [diffs]: PASS, INTENDED-DIFF (the other diffs exactly the pinned ones, or only
     * marked [ON_PURPOSE]) or FAIL; N/A first.
     */
    fun verdict(id: String, diffs: List<String>, notes: MutableList<String>): String {
        if (id in notApplicable) return "N/A"
        val got = diffs.distinct().filter { !it.startsWith(ON_PURPOSE) }
        val marked = diffs.distinct().filter { it.startsWith(ON_PURPOSE) }
        val pin = intended[id]
        if (pin != null) {
            notes.add(pin.differs)
            if (got == pin.diffs) return "INTENDED-DIFF"
            notes.add("pinned diffs no longer match: expected ${pin.diffs}")
            return "FAIL"
        }
        if (got.isNotEmpty()) return "FAIL"
        if (marked.isNotEmpty()) {
            notes.add(ON_PURPOSE + marked.map { it.removePrefix(ON_PURPOSE).substringBefore(":") }.distinct().sorted().joinToString(", "))
            return "INTENDED-DIFF"
        }
        if (id in quirks) notes.add("react quirk (CATALOG.md): native matches react")
        return "PASS"
    }

    /** Not applicable natively, with the reason. */
    val notApplicable = mapOf(
        "errors-render-error" to "role thrower: Compose has no error boundary (README v1 gaps)",
        "functions-wrong-return-type" to "a typed @OpenUIFunction declared String cannot return the number 42",
    )

    /**
     * Values a typed native component cannot hold, read in react's capture as the native test writes
     * them: a Boolean field (Toggle) typed "yes" in react is checked natively (gen.py: typing into a
     * Boolean field writes true).
     */
    val reactRewrites = mapOf("forms-own-form-statement-id-field" to listOf("\\\"yes\\\"" to "true", "\"yes\"" to "true"))

    fun react(id: String): OpenUIObject {
        var text = File(dir, "react/$id.json").readText()
        for ((from, to) in reactRewrites[id] ?: emptyList()) text = text.replace(from, to)
        return OpenUIValue.fromJson(text) as OpenUIObject
    }

    // ------------------------------------------------------------------ verdicts

    fun judge(id: String, lib: () -> OpenUILibrary) {
        val scn = scenarios[id] ?: error("no scenario $id")
        val notes = ArrayList<String>()
        val diffs = ArrayList<String>()
        var observed: OpenUIValue = OpenUIValue.NULL
        try {
            val library = lib()
            val obs = run(id, library)
            observed = jo("steps" to OpenUIArray(obs.steps.map { jo("step" to j(it.label), "text" to j(it.text), "result" to j(it.result)) }),
                "events" to OpenUIArray(obs.events.map { jo("step" to j(it.step), "streaming" to j(it.streaming), "kind" to j(it.kind), "data" to it.data) }))
            val react = react(id)
            compare(scn, react, obs, diffs, notes)
            val keys = (scn["observationKeys"] as OpenUIArray).items.mapNotNull { it.stringOrNull() }
            if ("signatures" in keys) {
                val p = Prompt.of(library.specJson)
                if (p == null) notes.add("signatures not compared: no built react-lang (-Dopenui.reactLang)") else compareSignatures(react, p, diffs)
            }
        } catch (t: Throwable) {
            diffs.add("threw: ${t::class.simpleName}: ${t.message?.take(300)}")
        }
        val verdict = verdict(id, diffs, notes)
        write(id, scn["area"]?.stringOrNull() ?: "", verdict, diffs, notes + listOfNotNull(notApplicable[id]), observed)
        if (verdict == "FAIL") throw AssertionError("$id: " + diffs.joinToString("\n  ", "\n  "))
    }

    fun write(id: String, area: String, verdict: String, diffs: List<String>, notes: List<String>, observed: OpenUIValue = OpenUIValue.NULL) {
        val o = jo("id" to j(id), "area" to j(area), "verdict" to j(verdict),
            "diffs" to OpenUIArray(diffs.distinct().map { j(it) }), "notes" to OpenUIArray(notes.distinct().map { j(it) }), "kotlin" to observed)
        File(resultsDir, "$id.json").writeText(o.toJson())
    }

    // ------------------------------------------------------------------ running

    fun run(id: String, library: OpenUILibrary): Observed {
        val scn = scenarios[id]!!
        val exec = Executors.newSingleThreadExecutor { r -> Thread(r, "contract-$id").apply { isDaemon = true } }
        val ctx = exec.asCoroutineDispatcher()
        try {
            return runBlocking(ctx) { Runner(scn, library, ctx).go() }
        } finally {
            ctx.close()
            exec.awaitTermination(1, TimeUnit.SECONDS)
        }
    }

    private class Runner(val scn: OpenUIObject, val library: OpenUILibrary, val ctx: kotlin.coroutines.CoroutineContext) {
        val rec = Recorder()
        var source by mutableStateOf("")
        var streaming by mutableStateOf(false)
        var mounted by mutableStateOf(false)
        var generation by mutableIntStateOf(0)
        var tools by mutableStateOf<OpenUIToolProvider?>(null)
        var initialState: String? = scn["initialState"]?.takeUnless { it.isNull }?.toJson()
        var lastState: String? = null
        val t0 = System.nanoTime()
        lateinit var scene: ImageComposeScene

        fun buildTools(): OpenUIToolProvider? {
            if (scn.keys.contains("toolProvider") && scn["toolProvider"]!!.isNull) return null
            val specs = (scn["tools"] as? OpenUIObject) ?: OpenUIObject.EMPTY
            val counters = HashMap<String, Int>()
            return ToolCaller(specs, counters)
        }

        inner class ToolCaller(val specs: OpenUIObject, val counters: HashMap<String, Int>) : OpenUIToolProvider {
            override suspend fun call(name: String, arguments: OpenUIValue): OpenUIValue {
                val args = arguments
                val t = specs[name] as? OpenUIObject ?: throw OpenUIToolNotFound(name, specs.keys)
                val call = counters.merge(name, 1, Int::plus)!!
                rec.add("toolCall", jo("tool" to j(name), "call" to j(call), "args" to args))
                val delays = t["delays"] as? OpenUIArray
                val ms = (delays?.getOrNull(call - 1)?.numberOrNull() ?: if (delays != null) 0.0 else t["delayMs"]?.numberOrNull() ?: 0.0).toLong()
                if (ms > 0) delay(ms)
                val failCalls = t["failCalls"] as? OpenUIArray
                val fails = if (failCalls != null) failCalls.items.any { it.numberOrNull()?.toInt() == call } else t["throws"] != null
                if (fails) {
                    val msg = t["throws"]?.stringOrNull() ?: "failed"
                    rec.add("toolResult", jo("tool" to j(name), "call" to j(call), "ok" to j(false), "error" to j(msg)))
                    throw RuntimeException(msg)
                }
                val r = t["returns"]
                val value = (r as? OpenUIObject)?.get("fnSource")?.stringOrNull()?.let { ToolFns.run(it, args, call) } ?: r ?: OpenUIValue.NULL
                rec.add("toolResult", jo("tool" to j(name), "call" to j(call), "ok" to j(true), "value" to value))
                return value
            }
        }

        suspend fun settle(ms: Long) {
            val end = System.nanoTime() + ms * 1_000_000
            var frames = 0
            do {
                scene.render(System.nanoTime() - t0)
                frames++
                delay(1)
            } while (System.nanoTime() < end || frames < 3)
        }

        fun snapshot(label: String, result: String?): StepObs {
            val nodes = scene.semanticsOwners.flatMap { it.getAllSemanticsNodes(mergingEnabled = false, skipDeactivatedNodes = true) }
            val text = StringBuilder()
            val insts = ArrayList<Inst>()
            for (n in nodes) {
                n.config.getOrNull(SemanticsProperties.Text)?.forEach { text.append(it.text) }
                val tag = n.config.getOrNull(SemanticsProperties.TestTag)
                if (tag != null && tag.startsWith("oui:")) rec.live[tag.removePrefix("oui:").toLong()]?.let { i ->
                    insts.add(Inst(i.uid, i.type).also { c -> c.sid = i.sid; c.props = i.props; c.meta = i.meta; c.handles = i.handles })
                }
            }
            return StepObs(label, text.toString().replace(Regex("\\s+"), " ").trim(), insts, result)
        }

        fun target(t: String, nodes: List<Inst>): Inst? {
            if (t.startsWith("@")) return nodes.firstOrNull { it.sid == t.substring(1) }
            val parts = t.split("#")
            val all = nodes.filter { it.type == parts[0] }
            return if (parts.size > 1) all.getOrNull(parts[1].toInt() - 1) else all.firstOrNull()
        }

        suspend fun go(): Observed {
            Rec.current = rec
            tools = buildTools()
            scene = ImageComposeScene(800, 8000, Density(1f), coroutineContext = ctx) {
                CompositionLocalProvider(LocalRecorder provides rec) {
                    if (mounted) key(generation) {
                        val st = rememberOpenUIState(initialState)
                        OpenUIView(source, streaming, library, state = st, tools = tools,
                            onAction = { rec.add("onAction", encEvent(it)) },
                            onError = { errs -> rec.add("onError", jo("codes" to OpenUIArray(errs.map { j(it.code.wire) }), "errors" to OpenUIArray(errs.map { e ->
                                jo("code" to j(e.code.wire), "message" to j(e.message), "statementId" to j(e.statementId), "component" to j(e.component),
                                    "path" to j(e.path), "toolName" to j(e.toolName), "hint" to j(e.hint), "severity" to j(e.severity?.name?.lowercase()), "source" to j(e.source.wire))
                            }))) },
                            onStateUpdate = { s -> lastState = s.toJson(); rec.add("onStateUpdate", jo("state" to s.value)) })
                    }
                }
            }
            val user = (scn["steps"] as? OpenUIArray)?.items?.map { it as OpenUIObject } ?: emptyList()
            val plan = ArrayList<OpenUIObject>()
            if (user.none { it.keys.contains("chunk") }) {
                val chunks = scn["chunks"] as? OpenUIArray
                if (chunks != null) {
                    chunks.items.forEach { plan.add(OpenUIObject.of("chunk" to it)) }
                    plan.add(OpenUIObject.of("end" to j(true)))
                } else plan.add(OpenUIObject.of("mount" to j(true)))
            }
            plan.addAll(user)
            val steps = ArrayList<StepObs>()
            var last: List<Inst> = emptyList()
            for ((i, step) in plan.withIndex()) {
                val label = "${i + 1}:" + step.keys.first { it != "settle" }
                rec.step = label
                var result: String? = null
                when {
                    step.keys.contains("chunk") -> { source += step["chunk"]!!.stringOrNull()!!; streaming = true; rec.streaming = true; mounted = true }
                    step.keys.contains("end") -> { streaming = false; rec.streaming = false }
                    step.keys.contains("mount") -> { source = scn["program"]!!.stringOrNull()!!; streaming = false; mounted = true }
                    step.keys.contains("rerender") -> {
                        val r = step["rerender"] as OpenUIObject
                        r["program"]?.stringOrNull()?.let { source = it }
                        r["isStreaming"]?.boolOrNull()?.let { streaming = it; rec.streaming = it }
                        if (r["newToolsIdentity"]?.boolOrNull() == true) tools = buildTools()
                    }
                    step.keys.contains("edit") -> {
                        source = mergeStatements(source, step["edit"]!!.stringOrNull()!!, step["rootId"]?.stringOrNull() ?: "root") + "\n"
                        result = source
                    }
                    step.keys.contains("unmount") -> mounted = false
                    step.keys.contains("remount") -> {
                        val r = step["remount"] as OpenUIObject
                        val init = r["initialState"]
                        initialState = if (init?.stringOrNull() == "\$lastState") lastState else init?.takeUnless { it.isNull }?.toJson()
                        tools = buildTools()
                        r["program"]?.stringOrNull()?.let { source = it }
                        streaming = false; rec.streaming = false
                        generation++
                        mounted = true
                    }
                    step.keys.contains("wait") -> settle(step["wait"]!!.numberOrNull()!!.toLong())
                    else -> {
                        val kind = listOf("press", "forcePress", "type", "focus", "blur", "set").first { step.keys.contains(it) }
                        val t = step[kind]!!.stringOrNull()!!
                        last = snapshot(label, null).nodes
                        val inst = target(t, last)
                        result = when {
                            inst == null -> "target not found: $t"
                            inst.handles[kind] == null -> "no $kind handle on $t"
                            else -> inst.handles[kind]!!(if (kind == "type") step["text"] else if (kind == "set") step["value"] else null)
                        }
                    }
                }
                settle(step["settle"]?.numberOrNull()?.toLong() ?: 15L)
                steps.add(snapshot(label, result))
            }
            mounted = false
            settle(5)
            scene.close()
            Rec.current = null
            val defs = ((OpenUIValue.fromJson(library.specJson) as? OpenUIObject)?.get("schema") as? OpenUIObject)?.get("\$defs") as? OpenUIObject
            return Observed(steps, rec.events.toList(), null, defs?.keys ?: emptyList())
        }
    }

    fun encEvent(e: OpenUIActionEvent): OpenUIValue = jo(
        "type" to j(e.type), "params" to e.params, "humanFriendlyMessage" to j(e.humanFriendlyMessage),
        "formName" to j(e.formName), "formState" to (e.formState?.value ?: OpenUIValue.NULL),
    )

    // ------------------------------------------------------------------ comparing

    private val MODELS = setOf("Series", "Point", "Line")

    private class RNode(val type: String, val sid: String?, val props: OpenUIValue, val rendered: OpenUIObject)

    private fun flatten(items: List<OpenUIValue>, out: MutableList<RNode>) {
        for (it in items) {
            val o = it as? OpenUIObject ?: continue
            val type = o["type"]?.stringOrNull()
            if (type != null) {
                val rendered = o["rendered"] as? OpenUIObject ?: OpenUIObject.EMPTY
                out.add(RNode(type, o["statementId"]?.stringOrNull(), o["props"] ?: OpenUIValue.NULL, rendered))
                for (k in rendered.keys) (rendered[k] as? OpenUIArray)?.let { flatten(it.items, out) }
            } else (o["items"] as? OpenUIArray)?.let { flatten(it.items, out) }
        }
    }

    /** react's encoding normalised: `$undefined` is null, a missing key is null. */
    private fun und(v: OpenUIValue?): OpenUIValue? = when {
        v == null || v.isNull -> null
        v is OpenUIObject && v["\$undefined"] != null -> null
        else -> v
    }

    private fun stripCt(v: OpenUIValue?): OpenUIValue? = when (v) {
        is OpenUIObject -> OpenUIObject(v.keys.filter { it != "componentType" }.map { it to (stripCt(v[it]) ?: OpenUIValue.NULL) })
        is OpenUIArray -> OpenUIArray(v.items.map { stripCt(it) ?: OpenUIValue.NULL })
        else -> v
    }

    /** Equal as PORTING.md section 4 reads them: null = absent = undefined, numbers by value, plans/bindings/rules by presence. */
    fun eq(r0: OpenUIValue?, k0: OpenUIValue?, deep: Boolean = false): Boolean {
        val r = und(r0)
        val k = und(k0)
        if (r is OpenUIObject && r["\$binding"] != null) return true
        if (k is OpenUIObject && k["\$bindingValue"] != null) return true
        if (r == null || k == null) return r == null && k == null
        if (r is OpenUIObject && r["\$action"] != null) return k is OpenUIObject && k["\$action"] != null
        if (k is OpenUIObject && k["\$rules"] != null) return r is OpenUIObject
        if (r is OpenUIObject && r["\$number"] != null) return k.numberOrNull()?.let { it.isNaN() || it.isInfinite() } == true
        if (r is OpenUIObject && r["\$component"] != null) {
            if (k !is OpenUIObject || k["\$component"]?.stringOrNull() != r["\$component"]?.stringOrNull()) return false
            return !(deep || r["\$component"]?.stringOrNull() in MODELS) || r["props"] == null || eq(r["props"], k["props"], deep)
        }
        return when (r) {
            is OpenUIObject -> k is OpenUIObject && (r.keys + k.keys).toSet().all { eq(r[it], k[it], deep) }
            is OpenUIArray -> k is OpenUIArray && r.size == k.size && r.items.indices.all { eq(r[it], k[it], deep) }
            else -> {
                val rn = r.numberOrNull()
                if (rn != null) k.numberOrNull() == rn else r == k
            }
        }
    }

    /**
     * A meta `value` slot (react: `JSON.stringify(ser(field.value))`): undefined and null read natively
     * as the type's empty value ("", 0, false, []), as the README says.
     */
    private fun sameMetaValue(react: OpenUIValue?, kotlin: OpenUIValue?): Boolean {
        if (eq(react, kotlin)) return true
        if (und(react) != null) return false
        val k = und(kotlin) ?: return true
        return k.stringOrNull() == "" || k.numberOrNull() == 0.0 || k.boolOrNull() == false || (k is OpenUIArray && k.size == 0)
    }

    private fun show(v: OpenUIValue?): String = (v ?: OpenUIValue.NULL).toJson().let { if (it.length > 160) it.take(160) + "…" else it }

    private fun events(list: List<OpenUIValue>, kind: String): List<OpenUIObject> =
        list.map { it as OpenUIObject }.filter { it["kind"]?.stringOrNull() == kind }

    fun compare(scn: OpenUIObject, react: OpenUIObject, obs: Observed, diffs: MutableList<String>, notes: MutableList<String>) {
        val id = scn["id"]!!.stringOrNull()!!
        val keys = (scn["observationKeys"] as OpenUIArray).items.mapNotNull { it.stringOrNull() }.toSet()
        val rsteps = (react["steps"] as OpenUIArray).items.map { it as OpenUIObject }
        if (rsteps.size != obs.steps.size) diffs.add("step count: react ${rsteps.size} vs kotlin ${obs.steps.size}")
        val revents = rsteps.flatMap { s -> (s["events"] as OpenUIArray).items }
        for ((i, rs) in rsteps.withIndex()) {
            val ks = obs.steps.getOrNull(i) ?: break
            val label = rs["step"]?.stringOrNull() ?: ks.label
            val rtext = rs["text"]?.stringOrNull() ?: ""
            if (rtext != ks.text) diffs.add("$label text: react \"$rtext\" vs kotlin \"${ks.text}\"")
            // results that matter natively: the merged text of an edit, a blocked or ignored press
            val rres = rs["result"]?.stringOrNull()
            if (rs["input"].let { it is OpenUIObject && it.keys.contains("edit") } && rres != ks.result) diffs.add("$label edit result: react ${show(j(rres))} vs kotlin ${show(j(ks.result))}")
            if (rres != null && (rres.startsWith("target not found") || rres.startsWith("ignored")) != (ks.result?.let { it.startsWith("target not found") || it.startsWith("ignored") } ?: false))
                diffs.add("$label result: react \"$rres\" vs kotlin \"${ks.result}\"")
            // tree: the components in document order (models are data natively), their props and meta
            val rn = ArrayList<RNode>().also { flatten((rs["tree"] as OpenUIArray).items, it) }.filter { it.type !in MODELS }
            val kn = ks.nodes.filter { it.type !in MODELS }
            if (rn.map { it.type } != kn.map { it.type }) {
                diffs.add("$label tree: react ${rn.map { it.type }} vs kotlin ${kn.map { it.type }}")
            }
            val byType = kn.groupBy { it.type }
            val seen = HashMap<String, Int>()
            for (r in rn) {
                val n = seen.merge(r.type, 1, Int::plus)!!
                val k = byType[r.type]?.getOrNull(n - 1) ?: continue
                val rp = r.props as? OpenUIObject ?: OpenUIObject.EMPTY
                val kp = k.props as? OpenUIObject ?: OpenUIObject.EMPTY
                for (p in (rp.keys + kp.keys).toSet()) if (!eq(rp[p], kp[p]))
                    diffs.add("${r.type}#$n.$p props: react ${show(rp[p])} vs kotlin ${show(kp[p])}")
                val km = k.meta as? OpenUIObject ?: continue
                for (m in listOf("value", "error", "loading", "streaming")) {
                    if (!km.keys.contains(m)) continue
                    // With `probe` observed, its transitions are compared below; a step's last flag depends on
                    // how long that step took to settle (a tool delay ending inside or after it).
                    if (m == "loading" && "probe" in keys) continue
                    val rv = r.rendered[m]?.stringOrNull() ?: ""
                    val kv = km[m]!!
                    val same = when (m) {
                        "value" -> sameMetaValue(runCatching { OpenUIValue.fromJson(rv.ifEmpty { "null" }) }.getOrNull(), kv)
                        else -> rv == (kv.stringOrNull() ?: kv.toJson())
                    }
                    if (!same) diffs.add("$label ${r.type}#$n $m: react ${show(j(rv))} vs kotlin ${show(kv)}")
                }
            }
        }
        val kevents = obs.events
        // onError: the sequence of code lists, `[]` included (consecutive repeats collapsed), then the last list field by field
        fun codeSeq(lists: List<List<String>>) = lists.fold(ArrayList<List<String>>()) { acc, l -> if (acc.lastOrNull() != l) acc.add(l); acc }
        val rErr = events(revents, "onError")
        val kErr = kevents.filter { it.kind == "onError" }.map { it.data as OpenUIObject }
        val rc = codeSeq(rErr.map { e -> (e["codes"] as OpenUIArray).items.map { it.stringOrNull()!! } })
        val kc = codeSeq(kErr.map { e -> (e["codes"] as OpenUIArray).items.map { it.stringOrNull()!! } })
        if (rc != kc) diffs.add("onError codes: react $rc vs kotlin $kc")
        val rLast = (rErr.lastOrNull()?.get("errors") as? OpenUIArray)?.items ?: emptyList()
        val kLast = (kErr.lastOrNull()?.get("errors") as? OpenUIArray)?.items ?: emptyList()
        if (rc == kc && rLast.size == kLast.size) for (i in rLast.indices) {
            val r = rLast[i] as OpenUIObject
            val k = kLast[i] as OpenUIObject
            for (f in listOf("message", "statementId", "component", "path", "toolName", "severity", "hint", "source")) if (!eq(r[f], k[f]))
                diffs.add("onError[${i}] ${r["code"]?.stringOrNull()} $f: react ${show(r[f])} vs kotlin ${show(k[f])}")
        }
        if ("onAction" in keys || events(revents, "onAction").isNotEmpty()) {
            val ra = events(revents, "onAction").map { stripCt(it["event"]) }
            val ka = kevents.filter { it.kind == "onAction" }.map { stripCt(it.data) }
            if (ra.size != ka.size) diffs.add("onAction: react ${ra.size} events ${ra.map { show(it) }} vs kotlin ${ka.size} ${ka.map { show(it) }}")
            else for (i in ra.indices) {
                val r = ra[i] as OpenUIObject
                val k = ka[i] as OpenUIObject
                for (f in listOf("type", "params", "humanFriendlyMessage", "formName", "formState")) {
                    val rv = r[f]
                    val kv = k[f]
                    val same = if (f == "formState") eq(und(rv) ?: OpenUIObject.EMPTY, und(kv) ?: OpenUIObject.EMPTY, deep = true)
                        else if (f == "params") eq(und(rv) ?: OpenUIObject.EMPTY, und(kv) ?: OpenUIObject.EMPTY, deep = true) else eq(rv, kv, deep = true)
                    if (!same) diffs.add("onAction[$i].$f: react ${show(rv)} vs kotlin ${show(kv)}")
                }
            }
        }
        val rs = events(revents, "onStateUpdate")
        val kst = kevents.filter { it.kind == "onStateUpdate" }
        // The call count: react fires twice per field edit (the same state twice in a row), natively once (verdict f).
        if (rs.isNotEmpty() != kst.isNotEmpty()) diffs.add("onStateUpdate: react ${rs.size} calls vs kotlin ${kst.size}")
        else if (rs.size != kst.size) {
            val once = rsteps.flatMap { st -> events((st["events"] as OpenUIArray).items, "onStateUpdate").map { "${st["step"]?.stringOrNull()}|" + canonical(stripCt(it["state"])) } }
                .fold(ArrayList<String>()) { a, x -> if (a.lastOrNull() != x) a.add(x); a }.size
            diffs.add((if (once == kst.size) ON_PURPOSE + "f: " else "") + "onStateUpdate count: react ${rs.size} vs kotlin ${kst.size}")
        }
        if (rs.isNotEmpty() && kst.isNotEmpty()) {
            val r = stripCt(rs.last()["state"])
            val k = stripCt((kst.last().data as OpenUIObject)["state"])
            if (!eq(r, k, deep = true)) diffs.add("onStateUpdate last: react ${show(r)} vs kotlin ${show(k)}")
        }
        val rt = events(revents, "toolCall").map { it["tool"]!!.stringOrNull() + " " + canonical(it["args"]) }
        val kt = kevents.filter { it.kind == "toolCall" }.map { (it.data as OpenUIObject).let { d -> d["tool"]!!.stringOrNull() + " " + canonical(d["args"]) } }
        if (rt != kt) diffs.add("toolCalls: react $rt vs kotlin $kt")
        fun result(d: OpenUIObject) = d["tool"]!!.stringOrNull() + " " +
            (if (d["ok"]?.boolOrNull() == true) "ok " + canonical(d["value"]) else "error " + (d["error"]?.stringOrNull() ?: ""))
        val rr = events(revents, "toolResult").map(::result)
        val kr = kevents.filter { it.kind == "toolResult" }.map { result(it.data as OpenUIObject) }
        if (rr != kr) diffs.add("toolResults: react $rr vs kotlin $kr")
        val rf = events(revents, "functionCall").map { it["name"]!!.stringOrNull() + canonical(it["args"]) }.toSet()
        val kf = kevents.filter { it.kind == "functionCall" }.map { (it.data as OpenUIObject).let { d -> d["name"]!!.stringOrNull() + canonical(d["args"]) } }.toSet()
        if (rf != kf) diffs.add("functionCalls: react $rf vs kotlin $kf")
        if ("probe" in keys) {
            fun seq(l: List<String>) = l.fold(ArrayList<String>()) { a, s -> if (a.lastOrNull() != s) a.add(s); a }
            val rp = seq(events(revents, "probe").map { "${it["loading"]!!.toJson()}/${it["isStreaming"]!!.toJson()}" })
            val kp = seq(kevents.filter { it.kind == "probe" }.map { (it.data as OpenUIObject).let { d -> "${d["loading"]!!.toJson()}/${d["isStreaming"]!!.toJson()}" } })
            if (rp != kp) diffs.add("probe (loading/streaming): react $rp vs kotlin $kp")
        }
        if ("jsonSchemaDefsOrder" in keys) {
            val r = (react["jsonSchemaDefsOrder"] as OpenUIArray).items.map { it.stringOrNull()!! }
            if (r != obs.defsOrder) diffs.add("\$defs order: react $r vs kotlin ${obs.defsOrder}")
        }
    }

    /** Signatures: the prompt lang-core builds from the exported spec must print react's signature lines. */
    fun compareSignatures(react: OpenUIObject, prompt: String, diffs: MutableList<String>) {
        for (group in listOf("signatures", "functionSignatures", "actionSignatures")) {
            val sigs = react[group] as? OpenUIObject ?: continue
            for (name in sigs.keys) {
                val sig = sigs[name]!!.stringOrNull()!!
                if (!prompt.contains(sig)) {
                    val mine = prompt.lines().firstOrNull { it.trimStart().startsWith("$name(") || it.trimStart().startsWith("@$name(") || it.contains(" $name(") } ?: "(none)"
                    diffs.add("signature $name: react `$sig` vs kotlin `${mine.trim()}`")
                }
            }
        }
    }

    fun canonical(v: OpenUIValue?): String = when (val x = und(v)) {
        null -> "null"
        is OpenUIObject -> x.keys.filter { und(x[it]) != null }.sorted().joinToString(",", "{", "}") { "\"$it\":" + canonical(x[it]) }
        is OpenUIArray -> x.items.joinToString(",", "[", "]") { canonical(it) }
        else -> x.numberOrNull()?.let { js(it) } ?: x.toJson()
    }
}
