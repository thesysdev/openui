import { parse } from "@openuidev/lang-core";
import { expect, it } from "vitest";
import { errorsOf, splitClosedFence, unwrapOpenUIFence } from "./diagnostics";

const schema = new Map([["Card", { params: [{ name: "children", required: true }] }]]);

it("errorsOf ignores the no-root fallback warning but reports a missing entry", () => {
  expect(errorsOf(parse("page = Card([])", schema, "Card"))).toEqual([]);
  expect(errorsOf(parse("x = 1", schema, "Card")).map((e) => e.code)).toEqual([
    "no-root",
    "missing-root",
  ]);
});

// A code block in a string, as markdown text can hold one: escaped on one line, or over lines.
const withCodeBlock = [
  'root = Card([MarkDownRenderer("Run:\\n```bash\\nnpm i\\n```")])',
  'root = Card([MarkDownRenderer("Run:\n```bash\nnpm i\n```\n")])',
];

it("splitClosedFence closes at a line that starts with ```, not at ``` in a string", () => {
  for (const code of withCodeBlock) {
    const open = "Here:\n```openui\n" + code + "\n";
    expect(splitClosedFence(open)).toBeNull();
    expect(splitClosedFence(open + "```\nDone")).toEqual({ body: open, closing: "```\nDone" });
  }
});

it("unwrapOpenUIFence keeps a code block in a string", () => {
  for (const code of withCodeBlock) {
    expect(unwrapOpenUIFence("```openui\n" + code + "\n```")).toBe(code);
  }
});
