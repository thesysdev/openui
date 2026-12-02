#!/usr/bin/env python3
"""Writes the typed test components of the DevX contract suite (scenarios.json) as Kotlin.

Each scenario's library becomes @OpenUIComponent functions (and @OpenUIModel / @OpenUIFunction /
@OpenUIAction declarations) written with the typed API, one small composable per role (PORTING.md
section 2). openui-ksp names are unique per compilation and scenarios reuse names with other props
(20 different `Card`s), so the scenarios are packed into buckets: one source set (one KSP run) each,
where every name has one definition.

    python3 -I scripts/gen.py <contract dir>      (writes src/b*/kotlin/...)

The output is checked in; rerun after scenarios.json changes. Only the libraries are read here: the
programs, steps and react captures are read at test time from OPENUI_CONTRACT_DIR.
"""
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MODULE = os.path.dirname(HERE)

MODELS = {"Series", "Point", "Line"}  # data-only components: @OpenUIModel natively (PORTING.md section 1)
NOT_APPLICABLE = {"errors-render-error"}  # role thrower: Compose has no error boundary

# Library functions, ported by hand from each fnSource (PORTING.md: "always tiny").
FUNCTIONS = {
    "({ amount, currency }) => `${currency} ${amount}`":
        ("amount: Double, currency: String", "String", 'fnCall("{n}", "amount" to j(amount), "currency" to j(currency))\n    return "$currency ${js(amount)}"'),
    "({ x }) => (x > 0 ? \"pos\" : null)":
        ("x: Double", "String?", 'fnCall("{n}", "x" to j(x))\n    return if (x > 0) "pos" else null'),
    "({ full }) => { const [first, last] = full.split(\" \"); return { first, last }; }":
        ("full: String", "SplitResult", 'fnCall("{n}", "full" to j(full))\n    val parts = full.split(" ")\n    return SplitResult(parts[0], parts.getOrElse(1) { "" })'),
    "({ i }) => (i === 0 ? 7 : \"seven\")":
        ("i: Double", "PickResult", 'fnCall("{n}", "i" to j(i))\n    return if (i == 0.0) PickResult.N(7.0) else PickResult.S("seven")'),
    "() => { throw new Error(\"kaput\"); }":
        ("x: {xt}", "String", 'fnCall("{n}", "x" to j(x))\n    throw IllegalStateException("kaput")'),
    "() => 42":
        ("", "String", 'fnCall("{n}")\n    return "42"  // not applicable: a typed String function cannot return the number 42'),
    "({ x }) => x * 2":
        ("x: Double", "Double", 'fnCall("{n}", "x" to j(x))\n    return x * 2'),
    "({ name, greeting }) => `${greeting ?? \"Hello\"}, ${name}`":
        ("name: String, greeting: String? = null", "String", 'fnCall("{n}", "name" to j(name), "greeting" to j(greeting))\n    return "${greeting ?: "Hello"}, $name"'),
}
FUNCTION_DECLS = {
    "SplitResult": "data class SplitResult(val first: String, val last: String)\n",
    "PickResult": "sealed interface PickResult {\n    @JvmInline value class N(val v: Double) : PickResult\n    @JvmInline value class S(val v: String) : PickResult\n}\n",
}


HARD = {"as", "break", "class", "continue", "do", "else", "false", "for", "fun", "if", "in", "interface", "is", "null",
        "object", "package", "return", "super", "this", "throw", "true", "try", "typealias", "typeof", "val", "var", "when", "while"}


def kid(n):
    return f"`{n}`" if n in HARD else n


def canon(x):
    return json.dumps(x, sort_keys=True)


def cap(s):
    return re.sub(r"[^A-Za-z0-9]", "_", s[:1].upper() + s[1:])


def kdoc(text, indent=""):
    text = (text or "").replace("*/", "* /")
    return f"{indent}/** {text} */\n" if text else ""


class Gen:
    """One bucket's Kotlin."""

    def __init__(self, pkg):
        self.pkg = pkg
        self.decls = []        # class declarations
        self.funs = []         # helper functions (encoders, drawers)
        self.names = set()
        self.kinds = {}

    def unique(self, base):
        n, i = base, 2
        while n in self.names:
            n, i = f"{base}{i}", i + 1
        self.names.add(n)
        return n

    # ---- types ----
    def kt(self, t, hint):
        """(kotlin type, enc(expr)->expr, draw(expr)->stmt, from(json expr)->expr|None) for a non-null value of t."""
        if t == "string":
            return ("String", lambda e: f"j({e})", lambda e: f"T({e})", lambda v: f"jsString({v})")
        if t == "number":
            return ("Double", lambda e: f"j({e})", lambda e: f"T({e})", lambda v: f"jsNumber({v})")
        if t == "integer":
            return ("Int", lambda e: f"j({e})", lambda e: f"T({e})", lambda v: f"jsNumber({v})?.toInt()")
        if t == "boolean":
            return ("Boolean", lambda e: f"j({e})", lambda e: f"T({e})", lambda v: f"jsBool({v})")
        if t == "any":
            return ("OpenUIValue", lambda e: f"jAny({e})", lambda e: f"R({e})", lambda v: v)
        if t == "children":
            return ("OpenUIChildren", lambda e: f"jKids({e}, ::encHandle)", lambda e: f"{e}?.invoke()", None)
        if t == "action":
            return ("OpenUIActionPlan", lambda e: f"jPlan({e})", lambda e: "", None)
        if t == "rules":
            return ("OpenUIRules", lambda e: f"jRules({e})", lambda e: "", None)
        if "enum" in t:
            cls = self.unique(t.get("name") or hint)
            ann = f'@OpenUIName("{t["name"]}")\n' if t.get("name") else ""
            entries = ", ".join(f'@OpenUIName({json.dumps(v)}) E{i}' for i, v in enumerate(t["enum"]))
            self.decls.append(f"{ann}enum class {cls} {{ {entries} }}\n")
            self.kinds[cls] = "enum"
            whens = "; ".join(f"{cls}.E{i} -> {json.dumps(v)}" for i, v in enumerate(t["enum"]))
            self.funs.append(f"fun {cls}.wire(): String = when (this) {{ {whens} }}\n")
            froms = "; ".join(f"{json.dumps(v)} -> {cls}.E{i}" for i, v in enumerate(t["enum"]))
            self.funs.append(f"fun from{cls}(v: OpenUIValue?): {cls}? = when (v?.stringOrNull()) {{ {froms}; else -> null }}\n")
            return (cls, lambda e: f"j({e}?.wire())", lambda e: f"T({e}?.wire())", lambda v: f"from{cls}({v})")
        if "array" in t:
            it, ie, idr, ifr = self.kt(t["array"], hint + "Item")
            return (f"List<{it}>", lambda e: f"jl({e}) {{ {ie('it')} }}", lambda e: f"{e}?.forEach {{ {idr('it')} }}",
                    (lambda v: f"jsList({v}) {{ {ifr('it')} }}") if ifr else None)
        if "record" in t:
            it, ie, _, _ = self.kt(t["record"], hint + "Value")
            return (f"Map<String, {it}>", lambda e: f"jm({e}) {{ {ie('it')} }}", lambda e: "", None)
        if "object" in t:
            cls = self.unique(t.get("name") or hint)
            ann = f'@OpenUIName("{t["name"]}")\n' if t.get("name") else ""
            fields, encs, draws = [], [], []
            for f in t["object"]:
                ft, fe, fd, _ = self.kt(f["type"], cls + cap(f["name"]))
                opt = f.get("optional")
                fields.append(f"val {kid(f['name'])}: {ft}{'? = null' if opt else ''}")
                encs.append(f'"{f["name"]}" to {fe("x." + kid(f["name"]))}')
            self.decls.append(f"{ann}data class {cls}({', '.join(fields)})\n")
            self.funs.append(f"fun enc{cls}(x: {cls}?): OpenUIValue = if (x == null) OpenUIValue.NULL else jo({', '.join(encs)})\n")
            return (cls, lambda e: f"enc{cls}({e})", lambda e: "", None)
        if "component" in t:
            n = t["component"]
            if n in MODELS:
                return (f"U{n}", lambda e: f"encM{n}({e})", lambda e: f"drawM{n}({e})", None)
            return (f"U{n}Component", lambda e: f"encH{n}({e})", lambda e: f"{e}?.invoke()", None)
        if "union" in t:
            cls = self.unique(t.get("name") or hint)
            ann = f'@OpenUIName("{t["name"]}")\n' if t.get("name") else ""
            cases, encs, draws, froms = [], [], [], []
            for i, c in enumerate(t["union"]):
                if isinstance(c, dict) and "literal" in c:
                    cases.append(f"    @OpenUIName({json.dumps(c['literal'])}) data object L{i} : {cls}")
                    encs.append(f"is {cls}.L{i} -> j({json.dumps(c['literal'])})")
                    draws.append(f"is {cls}.L{i} -> T({json.dumps(c['literal'])})")
                    froms.append(f"if (v?.stringOrNull() == {json.dumps(c['literal'])}) return {cls}.L{i}")
                    continue
                if isinstance(c, dict) and "object" in c:
                    fields, fencs = [], []
                    for f in c["object"]:
                        ft, fe, _, _ = self.kt(f["type"], cls + f"O{i}" + cap(f["name"]))
                        fields.append(f"val {kid(f['name'])}: {ft}{'? = null' if f.get('optional') else ''}")
                        fencs.append(f'"{f["name"]}" to {fe("x." + kid(f["name"]))}')
                    cases.append(f"    data class C{i}({', '.join(fields)}) : {cls}")
                    encs.append(f"is {cls}.C{i} -> jo({', '.join(fencs)})")
                    draws.append(f"is {cls}.C{i} -> {{}}")
                    continue
                ct, ce, cd, cf = self.kt(c, cls + f"V{i}")
                cases.append(f"    @JvmInline value class C{i}(val v: {ct}) : {cls}")
                encs.append(f"is {cls}.C{i} -> {ce('x.v')}")
                draws.append(f"is {cls}.C{i} -> {{ {cd('x.v')} }}")
                if c == "string":
                    froms.append(f"v?.stringOrNull()?.let {{ return {cls}.C{i}(it) }}")
                elif c == "number":
                    froms.append(f"v?.numberOrNull()?.let {{ return {cls}.C{i}(it) }}")
            self.decls.append(f"{ann}sealed interface {cls} {{\n" + "\n".join(cases) + "\n}\n")
            self.kinds[cls] = "union"
            self.funs.append(f"fun enc{cls}(x: {cls}?): OpenUIValue = when (x) {{ null -> OpenUIValue.NULL; " + "; ".join(encs) + " }\n")
            self.funs.append(f"@Composable fun draw{cls}(x: {cls}?) {{ when (x) {{ null -> {{}}; " + "; ".join(draws) + " } }\n")
            self.funs.append(f"fun from{cls}(v: OpenUIValue?): {cls}? {{ " + "; ".join(froms) + "; return null }\n")
            return (cls, lambda e: f"enc{cls}({e})", lambda e: f"draw{cls}({e})", lambda v: f"from{cls}({v})")
        if "binding" in t:
            raise ValueError("binding handled by caller")
        raise ValueError(f"type {t}")

    def prop(self, comp, p):
        """(param decl, enc expr, draw stmt, binding info|None)"""
        t, n, opt = p["type"], kid(p["name"]), p.get("optional")
        hint = comp + cap(p["name"])
        if isinstance(t, dict) and "binding" in t:
            vt, ve, vd, vf = self.kt(t["binding"], hint)
            kt = f"OpenUIBinding<{vt}?>" if opt else f"OpenUIBinding<{vt}>"
            return (f"{n}: {kt}", lambda e: "jb(" + ve(f"{e}.value") + ")", lambda e: vd(f"{e}.value"), (vt, vf, opt))
        kt, ke, kd, _ = self.kt(t, hint)
        if t in ("action", "rules"):
            decl = f"{n}: {kt}? = null"
        elif "default" in p:
            d = p["default"]
            if isinstance(t, dict) and "enum" in t:
                dv = f"{kt}.E{t['enum'].index(d)}"
            elif t == "number":
                dv = repr(float(d))
            else:
                dv = json.dumps(d)
            decl = f"{n}: {kt} = {dv}"
        elif opt:
            decl = f"{n}: {kt}? = null"
        else:
            decl = f"{n}: {kt}"
        return (decl, ke, kd, None)

    def component(self, c):
        name, role, cfg = c["name"], c["role"], c.get("cfg", {})
        doc = c.get("description", "")
        describes = [f" * @param {p['name']} {p['describe']}" for p in c["props"] if p.get("describe")]
        params, encs, draws, bindings, fns = [], [], [], {}, []
        for p in c["props"]:
            decl, enc, draw, b = self.prop(name, p)
            params.append(decl)
            fns.append((kid(p["name"]), enc, draw))
            encs.append(f'"{p["name"]}" to {enc(kid(p["name"]))}')
            draws.append((p["name"], draw(kid(p["name"]))))
            if b:
                bindings[p["name"]] = b
        docblock = f"/**\n * {doc}\n *\n" + "\n".join(describes) + "\n */\n" if describes else kdoc(doc)
        recv = lambda: ", ".join(f'"{n.strip("`")}" to {e("x." + n)}' for n, e, _ in fns)
        if name in MODELS:
            fields = ", ".join("val " + d for d in params)
            self.decls.append(f"{docblock}@OpenUIModel\n@OpenUIName(\"{name}\")\ndata class U{name}({fields})\n")
            self.funs.append(f"fun encM{name}(x: U{name}?): OpenUIValue = if (x == null) OpenUIValue.NULL else jc(\"{name}\", jo({recv()}))\n")
            mdraw = "\n        ".join(d("x." + n) for n, _, d in fns if d("x." + n))
            self.funs.append(f"@Composable fun drawM{name}(x: U{name}?) {{\n    if (x == null) return\n    Node(\"{name}\", encM{name}(x)) {{\n        {mdraw}\n    }}\n}}\n")
            return
        # the handle encoder (a parent reading this child), for children lists and component props
        self.funs.append(f"fun encH{name}(x: U{name}Component?): OpenUIValue = if (x == null) OpenUIValue.NULL else jc(\"{name}\", jo({recv()}))\n")
        self.handles.append(name)
        props_j = f"jo({', '.join(encs)})"
        body = self.role_body(name, role, cfg, c["props"], props_j, draws, bindings)
        self.decls.append(f"{docblock}@OpenUIName(\"{name}\")\n@OpenUIComponent\n@Composable\nfun U{name}({', '.join(params)}) {{\n{body}}}\n")

    def role_body(self, name, role, cfg, props, props_j, draws, bindings):
        ind = "    "
        drawn = lambda skip=(): "\n".join(f"{ind}{ind}{d}" for n, d in draws if d and n not in skip)
        if role == "view":
            return f'{ind}Node("{name}", {props_j}) {{\n{drawn()}\n{ind}}}\n'
        if role == "inspect":
            key = cfg.get("key", "children")
            p = next(p for p in props if p["name"] == key)
            if p["type"] == "children":
                lines = f"inspectKids({key}, ::encHandle)"
            else:
                comp = p["type"]["array"]["component"]
                lines = f'{key}.joinToString(" | ") {{ inspectLine(encH{comp}(it)) }}'
            return f'{ind}Node("{name}", {props_j}) {{\n{ind}{ind}T({lines})\n{ind}}}\n'
        if role == "probe":
            return (f"{ind}val loading = LocalOpenUIQueryLoading.current\n{ind}val streaming = LocalOpenUIIsStreaming.current\n"
                    f"{ind}probe(loading, streaming)\n"
                    f'{ind}Node("{name}", {props_j}, meta = jo("loading" to j(loading), "streaming" to j(streaming))) {{\n{drawn()}\n{ind}}}\n')
        if role == "form":
            fields = "\n".join(f"{ind}{ind}{ind}{d}" for n, d in draws if d and n != "name")
            return f'{ind}Node("{name}", {props_j}) {{\n{ind}{ind}OpenUIForm(name) {{\n{fields}\n{ind}{ind}}}\n{ind}}}\n'
        if role == "field":
            vp = cfg.get("valueProp", "value")
            np = cfg.get("nameProp", "name")
            vt, vf, opt = bindings[vp]
            fname = "name" if np != "__none__" else f'(LocalOpenUIStatementId.current ?: "{name}")'
            rules = "rules" if any(p["name"] == "rules" for p in props) else "null"
            default = f", default = {vp}.value" if cfg.get("storeDefault") else ""
            # A Boolean field cannot hold text: typing into it checks it (react stores the text as typed;
            # Contract.reactRewrites reads that capture with the text as true).
            conv = "true" if vt == "Boolean" else vf("v")
            write = f"f.value = {conv}" if opt else f"f.value = ({conv}) ?: return@h \"native: cannot write $v\""
            return (f"{ind}val f = rememberOpenUIField({fname}, {vp}, {rules}{default})\n"
                    f"{ind}val handles = mapOf<String, Handle>(\n"
                    f'{ind}{ind}"type" to h@{{ v -> if (!f.enabled) return@h "ignored: disabled while streaming"; f.focusChanged(true); {write}; null }},\n'
                    f'{ind}{ind}"focus" to h@{{ _ -> if (!f.enabled) return@h "ignored: disabled while streaming"; f.focusChanged(true); null }},\n'
                    f'{ind}{ind}"blur" to h@{{ _ -> if (!f.enabled) return@h "ignored: disabled while streaming"; f.focusChanged(false); null }},\n'
                    f"{ind})\n"
                    f'{ind}Node("{name}", {props_j}, meta = jo("value" to {self.enc_value(vt, "f.value")}, "error" to j(f.error ?: "")), handles = handles) {{}}\n')
        if role == "binding":
            prop = cfg.get("prop", "value")
            vt, vf, opt = bindings[prop]
            conv = vf("v")
            write = f"{prop}.value = {conv}" if opt else f"{prop}.value = ({conv}) ?: return@h \"native: cannot write $v\""
            return (f'{ind}val handles = mapOf<String, Handle>("set" to h@{{ v -> {write}; null }})\n'
                    f'{ind}Node("{name}", {props_j}, meta = jo("value" to {self.enc_value(vt, prop + ".value")}), handles = handles) {{\n{drawn((prop,))}\n{ind}}}\n')
        if role in ("button", "trigger", "itembutton"):
            has_variant = any(p["name"] == "variant" for p in props)
            validate = "false"
            if role == "button":
                validate = "variant?.wire() != \"secondary\"" if has_variant else "true"
            item = ', jo("itemIndex" to j(index), "itemTitle" to j(label))' if role == "itembutton" else ", null"
            return (f"{ind}val trigger = LocalOpenUITrigger.current\n{ind}val streaming = LocalOpenUIIsStreaming.current\n"
                    f"{ind}val press: (Boolean) -> String = {{ force -> if (streaming && !force) \"ignored: disabled while streaming\" else {{ trigger(label, action, {validate}{item}); \"plan started\" }} }}\n"
                    f'{ind}Node("{name}", {props_j}, handles = mapOf("press" to {{ _ -> press(false) }}, "forcePress" to {{ _ -> press(true) }})) {{\n{ind}{ind}T(label)\n{ind}}}\n')
        raise ValueError(role)

    def enc_value(self, vt, expr):
        # a field / binding value: scalars and enums by helper, others through their generated encoder
        if vt in ("String", "Double", "Int", "Boolean"):
            return f"j({expr})"
        if vt == "OpenUIValue":
            return f"jAny({expr})"
        if vt.startswith("List<"):
            return f"jl({expr}) {{ j(it) }}"
        if self.kinds.get(vt) == "enum":
            return f"j({expr}?.wire())"
        return f"enc{vt}({expr})"


def bucketize(scenarios):
    buckets = []  # list of (defs dict, [scenario])
    for s in scenarios:
        if "library" not in s or s["id"] in NOT_APPLICABLE:
            continue
        L = s["library"]
        mine = {}
        for c in L["components"]:
            mine["c:" + c["name"]] = canon({k: c[k] for k in c if k != "zod"})
        for f in L.get("functions") or []:
            mine["f:" + f["name"]] = canon(f)
        for a in L.get("actions") or []:
            mine["a:" + a["name"]] = canon(a)
        for defs, members in buckets:
            if all(defs.get(k, v) == v for k, v in mine.items()):
                defs.update(mine)
                members.append(s)
                break
        else:
            buckets.append((dict(mine), [s]))
    return buckets


HEADER = """// Generated by openui-contract/scripts/gen.py from the contract's scenarios.json: the typed test
// components of one bucket (PORTING.md section 2). Do not edit; rerun the script.
@file:Suppress("FunctionName", "UNUSED_PARAMETER", "RedundantNullableReturnType", "UNUSED_ANONYMOUS_PARAMETER")
package {pkg}

import androidx.compose.runtime.Composable
import contract.*
import dev.openui.annotations.OpenUIAction
import dev.openui.annotations.OpenUIComponent
import dev.openui.annotations.OpenUIFunction
import dev.openui.annotations.OpenUIModel
import dev.openui.annotations.OpenUIName
import dev.openui.compose.LocalOpenUIIsStreaming
import dev.openui.compose.LocalOpenUIQueryLoading
import dev.openui.compose.LocalOpenUIStatementId
import dev.openui.compose.LocalOpenUITrigger
import dev.openui.compose.OpenUIActionPlan
import dev.openui.compose.OpenUIBinding
import dev.openui.compose.OpenUIChildren
import dev.openui.compose.OpenUIForm
import dev.openui.compose.OpenUILibrary
import dev.openui.compose.OpenUIRules
import dev.openui.compose.OpenUIValue
import dev.openui.compose.rememberOpenUIField

"""


def main():
    contract = sys.argv[1]
    scenarios = json.load(open(os.path.join(contract, "scenarios.json")))["scenarios"]
    for d in os.listdir(os.path.join(MODULE, "src")) if os.path.isdir(os.path.join(MODULE, "src")) else []:
        if re.fullmatch(r"b\d\d", d):
            shutil.rmtree(os.path.join(MODULE, "src", d))
    buckets = bucketize(scenarios)
    names = []
    for bi, (defs, members) in enumerate(buckets, 1):
        b = f"b{bi:02d}"
        names.append(b)
        g = Gen(f"contract.{b}")
        g.handles = []
        comps, fns, acts = {}, {}, {}
        for s in members:
            for c in s["library"]["components"]:
                comps.setdefault(c["name"], c)
            for f in s["library"].get("functions") or []:
                fns.setdefault(f["name"], f)
            for a in s["library"].get("actions") or []:
                acts.setdefault(a["name"], a)
        for c in comps.values():
            g.component(c)
        fn_out = []
        used_decls = set()
        for f in fns.values():
            params, ret, body = FUNCTIONS[f["fnSource"]]
            xt = "Double" if any(p["type"] == "number" for p in f["params"]) else "String"
            params = params.replace("{xt}", xt)
            for k in FUNCTION_DECLS:
                if k in ret:
                    used_decls.add(k)
            fn_out.append(kdoc(f.get("description") or f["name"]) +
                          f'@OpenUIName("{f["name"]}")\n@OpenUIFunction\nfun u{f["name"]}({params}): {ret} {{\n    ' + body.replace("{n}", f["name"]) + "\n}\n")
        for k in sorted(used_decls):
            fn_out.insert(0, FUNCTION_DECLS[k])
        act_out = []
        for a in acts.values():
            fields = ", ".join(f"val {p['name']}: String" for p in a["params"])
            act_out.append(kdoc(a.get("description") or a["name"]) + f'@OpenUIName("{a["name"]}")\n@OpenUIAction\ndata class U{a["name"]}({fields})\n')
        # libraries per scenario
        libs = []
        for s in members:
            L = s["library"]
            cs = ", ".join(f"U{c['name']}Model" if c["name"] in MODELS else f"U{c['name']}Component" for c in L["components"])
            fs = ", ".join(f"U{f['name']}Function" for f in L.get("functions") or [])
            as_ = ", ".join(f"U{a['name']}Action" for a in L.get("actions") or [])
            root = s["root"]
            rootv = f"U{root}Model" if root in MODELS else f"U{root}Component"
            libs.append(f'    {json.dumps(s["id"])} to {{ OpenUILibrary(root = {rootv}, components = listOf({cs}), functions = listOf({fs}), actions = listOf({as_})) }},')
        hand = "\n".join(f"    is U{n}Component -> encH{n}(x)" for n in g.handles)
        out = HEADER.format(pkg=g.pkg)
        out += "\n".join(g.decls) + "\n" + "\n".join(fn_out) + "\n" + "\n".join(act_out) + "\n" + "\n".join(g.funs)
        out += f"\n/** A child component's handle as react's `{{$component, props}}`. */\nfun encHandle(x: Any?): OpenUIValue? = when (x) {{\n{hand}\n    else -> null\n}}\n"
        out += f"\nobject Bucket : ContractBucket {{\n    override val libraries: Map<String, () -> OpenUILibrary> = linkedMapOf(\n" + "\n".join(libs) + "\n    )\n}\n"
        test = (f"package contract.{b}\n\nimport contract.ContractSuite\n\n/** The contract scenarios of bucket {b} (see scripts/gen.py). */\n"
                f"class Contract{b.upper()}Test : ContractSuite(Bucket)\n")
        d = os.path.join(MODULE, "src", b, "kotlin", "contract", b)
        os.makedirs(d, exist_ok=True)
        open(os.path.join(d, "Library.kt"), "w").write(out)
        open(os.path.join(d, f"Contract{b.upper()}Test.kt"), "w").write(test)
    open(os.path.join(MODULE, "buckets.txt"), "w").write("\n".join(names) + "\n")
    print(f"{len(buckets)} buckets, {sum(len(m) for _, m in buckets)} scenarios")


if __name__ == "__main__":
    main()
