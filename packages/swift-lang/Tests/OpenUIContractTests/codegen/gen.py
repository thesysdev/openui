#!/usr/bin/env python3
"""Generates Generated/ContractLibraries.swift: each scenario's library of scenarios.json as typed
Swift components (@OpenUIComponent / @OpenUIModel), one struct per distinct component definition,
with the role behaviour of PORTING.md section 2. Only the libraries are generated; the programs,
steps and react's captures are read at run time from OPENUI_CONTRACT_DIR.

Usage: python3 gen.py <contract dir>   (writes ../Generated/ContractLibraries.swift)
Functions and actions are hand-written in FunctionsAndActions.swift (FUNCTIONS / ACTIONS below
name them).
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "Generated", "ContractLibraries.swift")

# A component whose only job is data is a model natively (PORTING.md section 1).
MODELS = {"Series", "Point", "Line"}

# (name, params json) -> hand-written @OpenUIFunction / @OpenUIAction type.
FUNCTIONS = {
    "FormatPrice": "F_FormatPrice", "Maybe": "F_Maybe", "Split": "F_Split", "Pick": "F_Pick",
    "Bad": "F_Bad", "Double": "F_Double", "Greet": "F_Greet",
}
ACTIONS = {("CopyToClipboard", True): "A_CopyToClipboardDescribed", ("CopyToClipboard", False): "A_CopyToClipboard",
           ("Track", False): "A_Track"}

SWIFT_KEYWORDS = {"default", "class", "struct", "enum", "protocol", "func", "var", "let", "in", "is", "as", "case",
                  "switch", "return", "repeat", "where", "true", "false", "nil", "self", "Self", "init", "operator",
                  "extension", "import", "static", "subscript", "if", "else", "for", "while", "do", "catch", "throw",
                  "throws", "try", "guard", "defer", "break", "continue", "fallthrough", "internal", "private",
                  "public", "fileprivate", "open", "inout", "typealias", "associatedtype", "deinit", "Any", "Type"}


RESERVED = {"body", "cjson", "cdraw", "cprops"}


def ident(name):
    if name in RESERVED:
        return "p_" + name
    return f"`{name}`" if name in SWIFT_KEYWORDS else name


def rename(name):
    """@OpenUIName for a prop whose Swift name differs from its wire name."""
    return f'@OpenUIName({json.dumps(name)}) ' if name in RESERVED else ""


def case_name(value):
    s = re.sub(r"[^A-Za-z0-9]+(.)", lambda m: m.group(1).upper(), str(value))
    s = re.sub(r"[^A-Za-z0-9_]", "", s)
    if not s or s[0].isdigit():
        s = "v" + s
    s = s[0].lower() + s[1:]
    return ident(s)


def refs(t, out):
    """Component names a type mentions."""
    if isinstance(t, dict):
        if "component" in t:
            out.add(t["component"])
        for k in ("array", "record", "binding"):
            if k in t:
                refs(t[k], out)
        for m in t.get("union", []):
            refs(m, out)
        for f in t.get("object", []):
            refs(f["type"], out)
    return out


def used_defs(types, defs):
    names = set()
    for t in types:
        refs(t, names)
    return sorted((n, defs[n]) for n in names if n in defs)


def swift_string(s):
    return json.dumps(s, ensure_ascii=False)


class Gen:
    def __init__(self):
        self.aux = {}          # key -> (swift name, declaration)
        self.comps = {}        # key -> swift name
        self.decls = []
        self.counter = 0

    def fresh(self, prefix):
        self.counter += 1
        return f"{prefix}{self.counter}"

    # ── types ──
    def stype(self, t, defs):
        """Swift type for a scenarios.json type (defs: component name -> swift name in this library)."""
        if isinstance(t, str):
            return {"string": "String", "number": "Double", "integer": "Int", "boolean": "Bool", "any": "OpenUIValue",
                    "children": "OpenUIChildren", "action": "OpenUIActionPlan", "rules": "OpenUIRules"}[t]
        if "enum" in t:
            return self.enum_type(t)
        if "literal" in t:
            return self.enum_type({"enum": [t["literal"]], **({"name": t["name"]} if "name" in t else {})})
        if "array" in t:
            return f"[{self.stype(t['array'], defs)}]"
        if "record" in t:
            return f"[String: {self.stype(t['record'], defs)}]"
        if "object" in t:
            return self.object_type(t, defs)
        if "component" in t:
            return defs[t["component"]]
        if "union" in t:
            return self.union_type(t, defs)
        if "binding" in t:
            return self.stype(t["binding"], defs)
        raise ValueError(t)

    def enum_type(self, t):
        key = "enum:" + json.dumps(t, sort_keys=True)
        if key in self.aux:
            return self.aux[key]
        name = self.fresh("E")
        self.aux[key] = name
        values = t["enum"]
        raw = "String" if all(isinstance(v, str) for v in values) else "Int"
        cases = "\n".join(f"    case {case_name(v)} = {swift_string(v) if raw == 'String' else v}" for v in values)
        attrs = f'@OpenUIName({swift_string(t["name"])})\n@OpenUIModel\n' if "name" in t else ""
        self.decls.append(f"""{attrs}enum {name}: {raw}, OpenUIChoice, CEncodable, CDrawable {{
{cases}
    var cjson: Any {{ rawValue }}
    var cdraw: AnyView {{ AnyView(CText("\\(rawValue)")) }}
}}""")
        return name

    def object_type(self, t, defs):
        key = "object:" + json.dumps(t, sort_keys=True) + json.dumps(used_defs([t], defs))
        if key in self.aux:
            return self.aux[key]
        name = self.fresh("O")
        self.aux[key] = name
        fields = [self.prop_decl(f, defs) for f in t["object"]]
        enc = ", ".join(f'({swift_string(f["name"])}, cenc({ident(f["name"])}))' for f in t["object"])
        attrs = f'@OpenUIName({swift_string(t["name"])})\n' if "name" in t else ""
        self.decls.append(f"""{attrs}@OpenUIModel(.inline)
struct {name}: CEncodable, CDrawable {{
{chr(10).join('    ' + f for f in fields)}
    var cjson: Any {{ cobject([{enc}]) }}
    var cdraw: AnyView {{ AnyView(EmptyView()) }}
}}""")
        return name

    def union_type(self, t, defs):
        key = "union:" + json.dumps(t, sort_keys=True) + json.dumps(used_defs([t], defs))
        if key in self.aux:
            return self.aux[key]
        name = self.fresh("U")
        self.aux[key] = name
        cases = []
        for i, m in enumerate(t["union"]):
            st = self.stype(m, defs)
            if isinstance(m, str):
                cn = {"string": "string", "number": "number", "integer": "integer", "boolean": "boolean"}.get(m, f"c{i}")
            elif "component" in m:
                cn = case_name(m["component"])
            elif "literal" in m:
                cn = case_name(m["literal"]) if m["literal"] is not None else "null"
                if m["literal"] is None:
                    raise ValueError("null literal in a component union")
            else:
                cn = f"c{i}"
            cases.append((cn, st))
        decl_cases = "\n".join(f"    case {cn}({st})" for cn, st in cases)
        enc_cases = "\n".join(f"        case .{cn}(let v): return cenc(v)" for cn, st in cases)
        draw_cases = "\n".join(f"        case .{cn}(let v): return cdrawAny(v)" for cn, st in cases)
        attrs = f'@OpenUIName({swift_string(t["name"])})\n' if "name" in t else ""
        self.decls.append(f"""{attrs}@OpenUIModel
enum {name}: CEncodable, CDrawable {{
{decl_cases}
    var cjson: Any {{
        switch self {{
{enc_cases}
        }}
    }}
    var cdraw: AnyView {{
        switch self {{
{draw_cases}
        }}
    }}
}}""")
        return name

    def literal(self, value, t):
        if isinstance(t, dict) and "enum" in t:
            return "." + case_name(value)
        if isinstance(value, bool):
            return "true" if value else "false"
        if isinstance(value, (int, float)):
            return repr(value)
        if isinstance(value, str):
            return swift_string(value)
        raise ValueError(value)

    def prop_decl(self, p, defs):
        t = p["type"]
        st = self.stype(t, defs)
        doc = (f"/// {p['describe']}\n    " if p.get("describe") else "") + rename(p["name"])
        if isinstance(t, dict) and "binding" in t:
            return f"{doc}@OpenUIBinding var {ident(p['name'])}: {st}{'?' if p.get('optional') else ''}"
        if "default" in p:
            return f"{doc}var {ident(p['name'])}: {st} = {self.literal(p['default'], t)}"
        optional = p.get("optional") or t in ("action", "rules")
        return f"{doc}var {ident(p['name'])}: {st}{'?' if optional else ''}"

    # ── components ──
    def component(self, c, defs):
        key = json.dumps(c, sort_keys=True) + json.dumps(used_defs([p["type"] for p in c["props"]], defs))
        if key in self.comps:
            return self.comps[key]
        name = self.fresh("K") + "_" + c["name"]
        self.comps[key] = name
        defs_self = dict(defs)
        defs_self[c["name"]] = name
        props = [self.prop_decl(p, defs) for p in c["props"]]
        pnames = [p["name"] for p in c["props"]]
        enc = ", ".join(f'({swift_string(n)}, cenc({self.read(p)}))' for n, p in zip(pnames, c["props"]))
        wire = swift_string(c["name"])
        doc = f"/// {c.get('description') or c['name']}"
        if c["name"] in MODELS:
            self.decls.append(f"""{doc}
@OpenUIName({wire})
@OpenUIModel
struct {name}: CEncodable, CDrawable {{
{chr(10).join('    ' + p for p in props)}
    var cjson: Any {{ ccomponent({wire}, [{enc}]) }}
    var cdraw: AnyView {{ AnyView(EmptyView()) }}
}}""")
            return name
        role = c["role"]
        cfg = c.get("cfg") or {}
        env = ["@Environment(\\.openUIStatementId) private var _sid",
               "@Environment(\\.openUIIsStreaming) private var _streaming",
               "@Environment(\\.openUIFormScope) private var _form"]
        if role in ("button", "trigger", "itembutton"):
            env.append("@Environment(\\.openUITrigger) private var _trigger")
        if role == "probe":
            env.append("@Environment(\\.openUIQueryLoading) private var _loading")
        body = self.body(c, role, cfg, wire, enc)
        self.decls.append(f"""{doc}
@OpenUIName({wire})
@OpenUIComponent
struct {name}: View, CEncodable, CDrawable {{
{chr(10).join('    ' + p for p in props)}
{chr(10).join('    ' + e for e in env)}
    var cjson: Any {{ ccomponent({wire}, [{enc}]) }}
    var cdraw: AnyView {{ AnyView(self) }}
    var cprops: [(String, Any)] {{ [{enc}] }}
    var body: some View {{
{body}
    }}
}}""")
        return name

    def read(self, p):
        n = ident(p["name"])
        return n

    def slots(self, c, skip):
        out = []
        for p in c["props"]:
            if p["name"] in skip:
                continue
            out.append(f'            CSlot({swift_string(p["name"])}) {{ cdrawAny({self.read(p)}) }}')
        return "\n".join(out) if out else "            EmptyView()"

    def body(self, c, role, cfg, wire, enc):
        reg = lambda handles: f'        let _t = CRec.register(props: [{enc}], handles: {handles})'
        shell = lambda inner: f"        CShell(_t, {wire}, _sid) {{\n{inner}\n        }}"
        if role in ("view", "thrower"):
            return reg("CHandles()") + "\n" + shell(self.slots(c, []))
        if role == "inspect":
            key = cfg.get("key", "children")
            return reg("CHandles()") + "\n" + shell(f'            CSlot("inspect") {{ CText(cinspect({ident(key)})) }}')
        if role == "probe":
            return (reg("CHandles()") + f"\n        let _ = CRec.probe(_t, _sid ?? {wire}, loading: _loading, streaming: _streaming)\n"
                    + shell('            CMeta("loading", "\\(_loading)")\n            CMeta("streaming", "\\(_streaming)")\n'
                            + self.slots(c, [])))
        if role == "form":
            return (reg("CHandles()") + "\n        OpenUIForm(name) { _ in\n" + shell(self.slots(c, ["name"])) + "\n        }")
        if role in ("button", "trigger", "itembutton"):
            has_variant = any(p["name"] == "variant" for p in c["props"])
            validate = ("((variant?.rawValue ?? \"primary\") == \"primary\")" if has_variant else "true") if role == "button" else "false"
            item = ', itemContext: .record([("itemIndex", .number(Double(index))), ("itemTitle", .string(label))])' if role == "itembutton" else ""
            act = "action" if any(p["name"] == "action" for p in c["props"]) else "nil"
            press = f"{{ _trigger(label, {act}, validateForm: {validate}{item}); return \"plan started\" }}"
            handles = (f"CHandles(press: {{ if _streaming {{ return \"ignored: disabled while streaming\" }}; "
                       f"_trigger(label, {act}, validateForm: {validate}{item}); return \"plan started\" }}, forcePress: {press})")
            return reg(handles) + "\n" + shell('            CSlot("label") { cdrawAny(label) }\n'
                                                '            CMeta("disabled", "\\(_streaming)")\n'
                                                '            CMeta("form", _form?.name ?? "(none)")')
        if role == "binding":
            prop = cfg.get("prop", "value")
            p = next(p for p in c["props"] if p["name"] == prop)
            st = self.stype(p["type"], {})
            opt = "?" if p.get("optional") else ""
            setter = (f"CHandles(set: {{ v in cset(${ident(prop)}, v, as: {st}{opt}.self) }})")
            return (reg(setter) + "\n" + shell(f'            CMeta("value", cjsonText({ident(prop)}))\n'
                                                  f'            CMeta("disabled", "\\(_streaming)")\n' + self.slots(c, [prop])))
        if role == "field":
            name_prop = cfg.get("nameProp", "name")
            value_prop = cfg.get("valueProp", "value")
            has_name = any(p["name"] == name_prop for p in c["props"])
            name_expr = ident(name_prop) if has_name else f"(_sid ?? {wire})"
            has_rules = any(p["name"] == "rules" for p in c["props"])
            vp = next(p for p in c["props"] if p["name"] == value_prop)
            st = self.stype(vp["type"], {}) + ("?" if vp.get("optional") else "")
            handles = (f"CHandles(type: {{ text in if !field.enabled {{ return \"ignored: disabled while streaming\" }}; "
                       f"return cassign(field.$value, text, as: {st}.self) }}, "
                       f"focus: {{ if !field.enabled {{ return \"ignored: disabled while streaming\" }}; field.focusChanged(true); return nil }}, "
                       f"blur: {{ if !field.enabled {{ return \"ignored: disabled while streaming\" }}; field.focusChanged(false); return nil }})")
            inner = (f'                CMeta("name", {name_expr})\n'
                     f'                CMeta("value", cjsonText(field.value))\n'
                     f'                CMeta("form", _form?.name ?? "(none)")\n'
                     f'                CMeta("error", field.error ?? "")\n'
                     f'                CMeta("disabled", "\\(!field.enabled)")')
            return (f"        OpenUIFormField({name_expr}, value: ${ident(value_prop)}, rules: {'rules' if has_rules else 'nil'}) {{ field in\n"
                    f"    {reg(handles)}\n"
                    f"            CShell(_t, {wire}, _sid) {{\n{inner}\n            }}\n        }}")
        raise ValueError(role)

    def library(self, scn):
        lib = scn["library"]
        defs = {}
        names = []
        for c in lib["components"]:
            n = self.component(c, defs)
            defs[c["name"]] = n
            names.append(n)
        root = defs[scn["root"]]
        fns = [FUNCTIONS.get(f["name"]) or ("F_BoomS" if f["params"][0]["type"] == "string" else "F_BoomN")
               for f in lib.get("functions", [])]
        acts = [ACTIONS[(a["name"], "description" in a)] for a in lib.get("actions", [])]
        args = f"root: {root}.self, components: [{', '.join(n + '.self' for n in names)}]"
        if fns:
            args += f", functions: [{', '.join(f + '.self' for f in fns)}]"
        if acts:
            args += f", actions: [{', '.join(a + '.self' for a in acts)}]"
        return f'        {swift_string(scn["id"])}: {{ try OpenUILibrary.validated({args}) }},'


def main():
    contract = sys.argv[1]
    scenarios = json.load(open(os.path.join(contract, "scenarios.json")))["scenarios"]
    g = Gen()
    entries = []
    for scn in scenarios:
        if "library" not in scn:
            continue
        entries.append(g.library(scn))
    src = ["// Generated by codegen/gen.py from scenarios.json: each scenario's library as typed components.",
           "// Do not edit; run `python3 Tests/OpenUIContractTests/codegen/gen.py <contract dir>`.",
           "#if os(macOS)", "@testable import OpenUI", "@testable import OpenUILang", "import SwiftUI", ""]
    src += [d + "\n" for d in g.decls]
    src += ["/// Each scenario's library, by scenario id.", "@MainActor enum ContractLibraries {",
            "    static let all: [String: @MainActor () throws -> OpenUILibrary] = ["]
    src += entries
    src += ["    ]", "}", "#endif", ""]
    with open(OUT, "w") as f:
        f.write("\n".join(src))
    print(f"{len(entries)} libraries, {len(g.comps)} component types, {len(g.aux)} aux types -> {OUT}")


if __name__ == "__main__":
    main()
