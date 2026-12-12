// The lang-core 1.2.0 reference for StreamingParityTest, which runs it at test time:
//   node reference.mjs [langCoreDir] [reactUiDir] [out.json]
// langCoreDir (or OPENUI_LANG_CORE) is a folder whose package.json resolves @openuidev/lang-core, by default
// this repository's packages/lang-core; reactUiDir (or OPENUI_REACT_UI) one that resolves
// @openuidev/react-ui, by default packages/react-ui; both after pnpm install and their build.
// Without out.json the result goes to stdout.
// (DUMP=<program> DUMP_TO=<file> also writes that program's projections, one per prefix, to compare
// with the Kotlin frames when a window's hash differs.)
// - spec: react-ui's library (openuiLibrary.toSpec()), the components the programs use.
// - programs: the OpenUI Lang programs of programs.json streamed one character at a time; the
//   projection of every prefix's result, hashed in windows of `step` prefixes, and the full projection
//   of the finished stream.
// - cases: hand-written streams (prose before the program, mismatched brackets, a redefined name) with
//   every frame, the finished result and the one-shot parse of the same text, in full.
// - keyOrder: JS key order of an object literal, as a state default and evaluated.
// The projection leaves out what the Kotlin port knowingly shapes differently: an error's `source`
// (some lang-core parser errors have none) and `hint` (the Kotlin library enriches every parse, as
// react-lang's createLibrary does; the bare lang-core parser does not), an empty `path`, a state default
// that is `undefined` (Kotlin has null), and repeats in meta.unresolved (each name is listed once).
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const langCore = process.argv[2] || process.env.OPENUI_LANG_CORE || new URL("../../../../../../lang-core", import.meta.url).pathname;
const reactUi = process.argv[3] || process.env.OPENUI_REACT_UI || new URL("../../../../../../react-ui", import.meta.url).pathname;
const out = process.argv[4];
const require = createRequire(join(langCore, "package.json"));
const { createStreamingParser, createParser, evaluate, parseExpression, tokenize } = require("@openuidev/lang-core");
const langCoreVersion = JSON.parse(readFileSync(join(dirname(require.resolve("@openuidev/lang-core")), "../package.json"), "utf8")).version;
if (!/^1\.[23]\./.test(langCoreVersion)) throw new Error(`lang-core 1.2 or 1.3 expected, found ${langCoreVersion}`);

const here = dirname(fileURLToPath(import.meta.url));
const { openuiLibrary } = createRequire(join(reactUi, "package.json"))("@openuidev/react-ui/genui-lib");
const spec = openuiLibrary.toSpec();
const STEP = 64;

/** JSON with sorted keys; elements always carry hasDynamicProps (undefined means true). */
function canon(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : canon(x))).join(",") + "]";
  const o = v.type === "element" ? { ...v, hasDynamicProps: v.hasDynamicProps !== false } : v;
  const keys = Object.keys(o).filter((k) => o[k] !== undefined && typeof o[k] !== "function").sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canon(o[k])).join(",") + "}";
}

function project(r) {
  const root = r.root
    ? { kind: "element", typeName: r.root.typeName, statementId: r.root.statementId, partial: r.root.partial,
        static: r.root.hasDynamicProps === false, json: r.root.hasDynamicProps === false ? JSON.parse(JSON.stringify(r.root)) : undefined }
    : r.rootExpression ? { kind: "expression" } : null;
  const m = r.meta;
  return canon({
    root,
    meta: { incomplete: m.incomplete, unresolved: [...new Set(m.unresolved)], orphaned: m.orphaned, statementCount: m.statementCount,
      errors: m.errors.map((e) => ({ code: e.code, message: e.message, statementId: e.statementId,
        component: e.component, path: e.path || undefined, severity: e.severity })) },
    state: Object.fromEntries(Object.entries(r.stateDeclarations ?? {}).map(([k, v]) => [k, v === undefined ? null : JSON.parse(JSON.stringify(v))])),
    queries: r.queryStatements.map((q) => q.statementId),
    mutations: r.mutationStatements.map((q) => q.statementId),
  });
}

const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

const programs = JSON.parse(readFileSync(join(here, "programs.json"), "utf8")).map(({ name, source }) => {
  const p = createStreamingParser(spec.schema, spec.root);
  const frames = [];
  for (const c of source) for (let i = 0; i < c.length; i++) frames.push(project(p.push(c[i])));
  if (process.env.DUMP === name) writeFileSync(process.env.DUMP_TO, frames.join("\n"));
  const checkpoints = [];
  for (let i = 0; i < frames.length; i += STEP) checkpoints.push(sha(frames.slice(i, i + STEP).join("\n")));
  return { name, source, checkpoints, finish: JSON.parse(project(p.getResult(true))) };
});

const caseSources = {
  "prose-with-paren": ["Here is the layout (one card", "\nroot = Stack([card])\ncard = Card([TextContent(\"Hi\")])\n"],
  "prose-with-question": ["Does this look right?\n", "root = Stack([TextContent(\"Yes\")])\n"],
  "prose-unclosed-quote": ["You're set\nroot = Stack([TextContent(\"A\")])\n"],
  "mismatched-object-closer": ["$s = {k: 1)\nroot = Stack([a])\n", "a = TextContent(\"x\")\n"],
  "mismatched-closer": ["root = Stack([a)\na = TextContent(\"x\")\nb = TextContent(\"y\")\n"],
  "extra-closer": ["root = Stack([a]))\na = TextContent(\"x\")\n"],
  "redefined": ["root = Stack([a])\na = TextContent(\"x\")\na = TextContent(\"y\")\n"],
  "redefined-in-chunks": ["root = Stack([a])\na = TextContent(\"x\")\n", "a = TextContent(\"y", "\")"],
  "plain": ["root = Stack([a, b])\na = TextContent(\"x\")\n", "b = TextContent(\"y\")"],
};
const cases = Object.entries(caseSources).map(([name, chunks]) => {
  const p = createStreamingParser(spec.schema, spec.root);
  const frames = chunks.map((c) => JSON.parse(project(p.push(c))));
  const finish = JSON.parse(project(p.getResult(true)));
  const batch = JSON.parse(project(createParser(spec.schema, spec.root).parse(chunks.join(""))));
  return { name, chunks, frames, finish, batch };
});

// Key order: integer-like keys first ascending, then the rest in insertion order.
const keySource = "$x = 1\n$s = {b: 1, \"2\": 2, a: 3, \"10\": 4}\nroot = Stack([TextContent(\"t\")])\n";
const keyResult = createParser(spec.schema, spec.root).parse(keySource);
const expression = "{b: $x, \"2\": 2, a: 3, \"10\": 4}";
const evaluated = evaluate(parseExpression(tokenize(expression)), { getState: (n) => (n === "$x" ? 1 : undefined), resolveRef: () => undefined });
const keyOrder = { source: keySource, stateKeys: Object.keys(keyResult.stateDeclarations.$s), expression, evaluatedKeys: Object.keys(evaluated) };

const result = JSON.stringify({ langCore: langCoreVersion, step: STEP, spec, programs, cases, keyOrder }) + "\n";
if (out) writeFileSync(out, result);
else process.stdout.write(result);
