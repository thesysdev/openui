import { describe, expect, it } from "vitest";
import { mergeStatements } from "../merge";

const program = `root = Stack([a, b])
a = Text("A")
b = Text("B")`;
const fenced = "```openui\n" + program + "\n```";

describe("mergeStatements with a fenced existing program", () => {
  it.each([
    ["an apostrophe before the fence", `Here's the UI:\n${fenced}`],
    ["an apostrophe after the fence", `${fenced}\nThat's it.`],
    ["no prose", fenced],
  ])("keeps the program with %s", (_name, existing) => {
    expect(mergeStatements(existing, 'a = Text("new")')).toBe(
      'root = Stack([a, b])\na = Text("new")\nb = Text("B")',
    );
  });

  it("keeps statements that a new root still references", () => {
    const patch = 'root = Stack([a, b, c])\nc = Text("C")';
    expect(mergeStatements(`Here's the UI:\n${fenced}`, patch)).toBe(
      'root = Stack([a, b, c])\na = Text("A")\nb = Text("B")\nc = Text("C")',
    );
  });

  it("returns the existing text when the patch has no statements", () => {
    const existing = `Here's the UI:\n${fenced}`;
    expect(mergeStatements(existing, "Nothing to change.")).toBe(existing);
  });

  it("keeps a code block inside a string of an unfenced program", () => {
    const code = 'code = Text("```js\nlet x = 1\n```")';
    const existing = `root = Stack([a, code])\na = Text("A")\n${code}`;
    expect(mergeStatements(existing, 'a = Text("new")')).toBe(
      `root = Stack([a, code])\na = Text("new")\n${code}`,
    );
  });
});
