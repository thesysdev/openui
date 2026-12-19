import { describe, expect, it } from "vitest";
import { parse } from "../index";
import { tokenize } from "../lexer";
import { createStreamParser } from "../parser";
import { T } from "../tokens";
import type { ParamMap } from "../types";

// Schema matching the shapes used in #1445's repro (spec/fixtures/1.0/library.json subset)
const schema: ParamMap = new Map([
  ["Stack", { params: [{ name: "children", required: true }] }],
  ["Text", { params: [{ name: "text", required: true }] }],
]);

const textOf = (input: string): unknown => {
  const r = parse(input, schema);
  const root = r.root as { props?: { children?: Array<{ props?: unknown }> } } | null;
  return (root?.props?.children?.[0] as { props?: { text?: unknown } } | undefined)?.props?.text;
};

const strToken = (input: string): string | undefined => {
  for (const t of tokenize(input)) if (t.t === T.Str) return (t as { v?: string }).v;
  return undefined;
};

describe("#1445: double-quoted strings decode JSON escapes even with raw control characters", () => {
  it("case 1 (control): escapes on one line decode", () => {
    expect(textOf('root = Stack([a])\na = Text("He said \\"hi\\"")')).toBe('He said "hi"');
  });

  it("case 2: a raw newline inside the string does not disable decoding", () => {
    expect(textOf('root = Stack([a])\na = Text("He said\n\\"hi\\"")')).toBe('He said\n"hi"');
  });

  it("case 3: a raw tab and a \\uXXXX escape decode together", () => {
    expect(textOf('root = Stack([a])\na = Text("Tab\there \\u0041")')).toBe("Tab\there A");
  });

  it("raw carriage return and \\r escape decode distinctly", () => {
    expect(textOf('root = Stack([a])\na = Text("a\\rb")')).toBe("a\rb");
  });

  it("full escape set: \\/ \\b \\f decode like JSON", () => {
    expect(textOf('root = Stack([a])\na = Text("\\/ \\b \\f")')).toBe("/ \b \f");
  });

  it("surrogate-pair emoji via two \\u escapes decodes", () => {
    expect(textOf('root = Stack([a])\na = Text("\\ud83d\\ude00")')).toBe("😀");
  });

  it("an unknown escape keeps its backslash instead of corrupting the string", () => {
    expect(textOf('root = Stack([a])\na = Text("a\\zb")')).toBe("a\\zb");
  });
});

describe("#1445: incomplete \\u escape while streaming", () => {
  // A \u escape whose hex digits are still arriving is explicitly
  // implementation-defined in 1.0 (spec/language.md, "Implementation-defined in
  // 1.0, and untested: ... a partly received unicode escape under implicit
  // closing"), so this suite pins the choice rather than deriving it: completed
  // escapes decode immediately and the partial \u stays as written until its
  // remaining digits arrive. The normative half of section 4 rule 2 — a buffer
  // ending on a lone backslash gets that backslash, then the closing quote — is
  // covered by streaming/006-truncated-string-escape.
  it("case 4a: chunk ending inside a \\u escape decodes the completed escapes around it", () => {
    // The string is still open (streaming); autoClose appended the closing quote.
    // Everything before the incomplete \u must decode normally.
    const needle = strToken('a = Text("say \\"hi\\" \\u00');
    expect(needle).toBe('say "hi" \\u00');
  });

  it("case 4b: the streaming parser renders decoded text while the \\u escape is incomplete", () => {
    const sp = createStreamParser(schema);
    const snap = sp.push('root = Stack([a])\na = Text("say \\"hi\\" \\u00');
    const root = snap.root as {
      props?: { children?: Array<{ props?: { text?: unknown } }> };
    } | null;
    expect((root?.props?.children?.[0] as { props?: { text?: unknown } })?.props?.text).toBe(
      'say "hi" \\u00',
    );
  });

  it("case 4c: once the \\u escape completes, the character decodes", () => {
    const sp = createStreamParser(schema);
    sp.push('root = Stack([a])\na = Text("say \\"hi\\" \\u004');
    const snap = sp.push('1")');
    const root = snap.root as {
      props?: { children?: Array<{ props?: { text?: unknown } }> };
    } | null;
    expect((root?.props?.children?.[0] as { props?: { text?: unknown } })?.props?.text).toBe(
      'say "hi" A',
    );
  });
});

describe("#1445: unterminated string keeps previously decoded escapes (lexer level)", () => {
  it("an unterminated string token still decodes valid escapes", () => {
    const raw = 'a = Text("He said \\"hi\\"';
    const needle = strToken(raw);
    expect(needle).toBe('He said "hi"');
  });

  it("a trailing lone backslash is kept literally", () => {
    const raw = 'a = Text("x\\';
    const needle = strToken(raw);
    expect(needle).toBe("x\\");
  });
});
