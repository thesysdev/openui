// What the generated test components (src/b*/, scripts/gen.py) draw and record: the role helpers of
// PORTING.md section 2. Every component draws inside one Node, which records the props it received
// (encoded like react's capture), its meta slots and its interaction handles, and tags its box so the
// driver finds it in document order.
package contract

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.openui.compose.LocalOpenUIStatementId
import dev.openui.compose.OpenUIActionPlan
import dev.openui.compose.OpenUIArray
import dev.openui.compose.OpenUIChild
import dev.openui.compose.OpenUIChildren
import dev.openui.compose.OpenUIEntry
import dev.openui.compose.OpenUIObject
import dev.openui.compose.OpenUIRender
import dev.openui.compose.OpenUIRules
import dev.openui.compose.OpenUIValue
import dev.openui.lang.PropValue
import java.util.concurrent.atomic.AtomicLong

/** An interaction on a component (`press`, `type`, `set`, ...): returns the step result, or null. */
typealias Handle = (OpenUIValue?) -> String?

/** One drawn component instance. */
class Inst(val uid: Long, val type: String) {
    var sid: String? = null
    var props: OpenUIValue = OpenUIValue.NULL
    var meta: OpenUIValue = OpenUIValue.NULL
    var handles: Map<String, Handle> = emptyMap()
}

/** One recorded event (`onError`, `onAction`, `toolCall`, ...) with the step it happened in. */
class Ev(val step: String, val streaming: Boolean, val kind: String, val data: OpenUIValue)

class Recorder {
    val live = HashMap<Long, Inst>()
    val events = ArrayList<Ev>()
    var step = "mount"
    var streaming = false
    var lastProbe: String? = null
    fun add(kind: String, data: OpenUIValue) { events.add(Ev(step, streaming, kind, data)) }
}

/** The recorder of the scenario running now (functions and probes record through it). */
object Rec {
    @Volatile var current: Recorder? = null
}

val LocalRecorder = staticCompositionLocalOf<Recorder?> { null }
private val uids = AtomicLong()

@Composable
fun Node(type: String, props: OpenUIValue, meta: OpenUIValue = OpenUIValue.NULL, handles: Map<String, Handle> = emptyMap(), content: @Composable () -> Unit) {
    val rec = LocalRecorder.current
    val inst = remember { Inst(uids.incrementAndGet(), type) }
    inst.sid = LocalOpenUIStatementId.current
    inst.props = props
    inst.meta = meta
    inst.handles = handles
    rec?.live?.put(inst.uid, inst)
    DisposableEffect(inst) { onDispose { rec?.live?.remove(inst.uid) } }
    Column(Modifier.testTag("oui:${inst.uid}")) { content() }
}

// ---- drawing (react renderNode of each prop) ----

fun js(d: Double): String = OpenUIValue.of(d).toJsString()

@Composable fun T(s: String?) { if (!s.isNullOrEmpty()) BasicText(s) }
@Composable fun T(d: Double?) { if (d != null) BasicText(js(d)) }
@Composable fun T(i: Int?) { if (i != null) BasicText(i.toString()) }
@Composable fun T(b: Boolean?) { if (b != null) BasicText(b.toString()) }
@Composable fun R(v: OpenUIValue?) { if (v != null) OpenUIRender(v) }

// ---- encoding what a component received, as react's capture does ----

fun j(s: String?): OpenUIValue = if (s == null) OpenUIValue.NULL else OpenUIValue.of(s)
fun j(d: Double?): OpenUIValue = if (d == null) OpenUIValue.NULL else OpenUIValue.of(d)
fun j(i: Int?): OpenUIValue = if (i == null) OpenUIValue.NULL else OpenUIValue.of(i.toDouble())
fun j(b: Boolean?): OpenUIValue = if (b == null) OpenUIValue.NULL else OpenUIValue.of(b)
fun jo(vararg p: Pair<String, OpenUIValue>): OpenUIValue = OpenUIObject(p.toList())
fun <T> jl(l: List<T>?, f: (T) -> OpenUIValue): OpenUIValue = if (l == null) OpenUIValue.NULL else OpenUIArray(l.map(f))
fun <T> jm(m: Map<String, T>?, f: (T) -> OpenUIValue): OpenUIValue = if (m == null) OpenUIValue.NULL else OpenUIObject(m.map { (k, v) -> k to f(v) })
fun jc(name: String, props: OpenUIValue): OpenUIValue = jo("\$component" to j(name), "props" to props)
/** An `any` value; parser-made elements as react's `{$component, props}`. */
fun jAny(v: OpenUIValue?): OpenUIValue = when (v) {
    null -> OpenUIValue.NULL
    is dev.openui.lang.ElementNode -> jc(v.typeName, jAny(v.props))
    is OpenUIObject -> OpenUIObject(v.keys.map { it to jAny(v[it]) })
    is OpenUIArray -> OpenUIArray(v.items.map { jAny(it) })
    else -> v
}

/** A two-way prop: react's capture shows the raw prop (a literal or `$binding`), the driver compares the value through the meta slot. */
fun jb(v: OpenUIValue): OpenUIValue = jo("\$bindingValue" to v)
fun jPlan(p: OpenUIActionPlan?): OpenUIValue = if (p == null) OpenUIValue.NULL else jo("\$action" to j(true))
fun jRules(r: OpenUIRules?): OpenUIValue = if (r == null) OpenUIValue.NULL else jo("\$rules" to j(true))

private val entryGetter by lazy {
    OpenUIChild::class.java.declaredMethods.first { it.name.startsWith("getEntry") }.also { it.isAccessible = true }
}

/** A string or number child's value (OpenUIChild keeps it internal; read for the test only). */
@OptIn(dev.openui.compose.OpenUIInternalApi::class)
fun scalarOf(c: OpenUIChild): OpenUIValue? = (entryGetter.invoke(c) as? OpenUIEntry.Scalar)?.value

fun jKids(c: OpenUIChildren?, enc: (Any?) -> OpenUIValue?): OpenUIValue {
    if (c == null) return OpenUIValue.NULL
    return OpenUIArray(c.map { child ->
        child.component?.let(enc) ?: child.typeName?.let { jc(it, OpenUIValue.NULL) } ?: scalarOf(child) ?: OpenUIValue.NULL
    })
}

// ---- inspect role ----

/** JSON as JSON.stringify writes it, null entries left out (natively absent and null are one). */
fun jsJson(v: OpenUIValue): String = when (v) {
    is OpenUIObject -> v.keys.filter { v[it]?.isNull == false }.joinToString(",", "{", "}") { OpenUIValue.of(it).toJson() + ":" + jsJson(v[it]!!) }
    is OpenUIArray -> v.items.joinToString(",", "[", "]") { jsJson(it) }
    is PropValue.Num -> v.toJsString()
    else -> v.toJson()
}

fun inspectLine(v: OpenUIValue): String {
    val o = v as? OpenUIObject ?: return "null:null"
    return (o["\$component"]?.stringOrNull() ?: "?") + jsJson(o["props"] ?: OpenUIObject.EMPTY)
}

fun inspectKids(c: OpenUIChildren, enc: (Any?) -> OpenUIValue?): String = c.joinToString(" | ") { child ->
    val h = child.component?.let(enc)
    when {
        h != null -> inspectLine(h)
        child.typeName != null -> child.typeName + "{}"
        else -> when (val s = scalarOf(child)) {
            null -> "?"
            is PropValue.Str -> "string:" + s.toJson()
            is PropValue.Num -> "number:" + s.toJsString()
            is PropValue.Bool -> "boolean:" + s.toJson()
            is OpenUIArray -> "array(${s.size})"
            else -> if (s.isNull) "null:null" else "object:" + jsJson(s)
        }
    }
}

// ---- probe, functions ----

fun probe(loading: Boolean, streaming: Boolean) {
    val r = Rec.current ?: return
    val key = "$loading/$streaming"
    if (r.lastProbe != key) {
        r.lastProbe = key
        r.add("probe", jo("loading" to j(loading), "isStreaming" to j(streaming)))
    }
}

fun fnCall(name: String, vararg args: Pair<String, OpenUIValue>) {
    Rec.current?.add("functionCall", jo("name" to j(name), "args" to jo(*args)))
}

// ---- values written by a step (`type`, `set`), converted to the binding's type ----

fun jsString(v: OpenUIValue?): String? = v?.stringOrNull() ?: v?.takeIf { it.numberOrNull() != null || it.boolOrNull() != null }?.toJsString()
fun jsNumber(v: OpenUIValue?): Double? = v?.numberOrNull() ?: v?.stringOrNull()?.toDoubleOrNull()
fun jsBool(v: OpenUIValue?): Boolean? = v?.boolOrNull() ?: v?.stringOrNull()?.let { it == "true" }
fun <T> jsList(v: OpenUIValue?, f: (OpenUIValue) -> T?): List<T>? = (v as? OpenUIArray)?.items?.mapNotNull(f)
