import { describe, expect, it } from "vitest";
import { createStreamParser, parse } from "../parser";
import type { ParamMap, ValidationError } from "../types";

// ── Test schema ──────────────────────────────────────────────────────────────

/**
 * Minimal schema used across tests.
 *
 * Stack takes one param (children), Title takes one (text),
 * Table takes two (columns, rows). These cover the common test cases.
 */
const schema: ParamMap = new Map([
  ["Stack", { params: [{ name: "children", required: true }] }],
  ["Title", { params: [{ name: "text", required: true }] }],
  [
    "Table",
    {
      params: [
        { name: "columns", required: true },
        { name: "rows", required: true },
      ],
    },
  ],
]);

// ── Helpers ───────────────────────────────────────────────────────────────────

const errors = (input: string) => parse(input, schema).meta.errors;
const codes = (input: string) => errors(input).map((e: { code: string }) => e.code);

// ── unknown-component ────────────────────────────────────────────────────────

describe("unknown-component", () => {
  it("reports when component name is not in schema", () => {
    const result = parse('root = DataTable("col")', schema);
    expect(result.meta.errors).toHaveLength(1);
    expect(result.meta.errors[0]).toMatchObject({
      code: "unknown-component",
      component: "DataTable",
    });
  });

  it("drops unknown component from tree (returns null)", () => {
    const result = parse('root = DataTable("col")', schema);
    expect(result.root).toBeNull();
  });

  it("reports all unknown components in a tree", () => {
    const r = codes('root = Stack([Ghost("a")])\n');
    expect(r).toContain("unknown-component");
  });

  it("does not report for known component names", () => {
    const result = parse('root = Stack(["hello"])', schema);
    expect(codes('root = Stack(["hello"])')).not.toContain("unknown-component");
    expect(result.meta.errors).toHaveLength(0);
  });
});

// ── excess-args ───────────────────────────────────────────────────────────────

describe("excess-args", () => {
  it("reports excess-args error but still renders with valid args", () => {
    const result = parse('root = Title("hello", "extra")', schema);
    expect(codes('root = Title("hello", "extra")')).toContain("excess-args");
    // Extra args dropped, first arg maps correctly
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe("hello");
  });

  it("excess-args message lists count", () => {
    const errs = errors('root = Title("hello", "extra", "more")');
    const excess = errs.find((e: { code: string }) => e.code === "excess-args");
    expect(excess).toBeDefined();
    expect(excess!.message).toContain("2 excess dropped");
  });

  it("does not report when arg count matches param count", () => {
    expect(codes('root = Title("hello")')).not.toContain("excess-args");
  });

  it("does not report when fewer args than params (handled by missing-required)", () => {
    expect(codes("root = Table([], [])")).not.toContain("excess-args");
  });
});

// ── excess-args: severity and dropped args ───────────────────────────────────

describe("excess-args severity and dropped args", () => {
  /**
   * Schema for the issue's repro: `Table` takes one param (columns) and `Col`
   * is a column, so the dropped `null` lands past the signature.
   */
  const tableSchema: ParamMap = new Map([
    ["Stack", { params: [{ name: "children", required: true }] }],
    ["Table", { params: [{ name: "columns", required: true }] }],
    [
      "Col",
      {
        params: [
          { name: "label", required: true },
          { name: "values", required: false },
        ],
      },
    ],
  ]);

  const REPRO = [
    "root = Stack([tbl])",
    'tbl = Table([Col("Owner", ["Ana", "Ben"]), Col("Task", ["Draft", "Review"])], null)',
  ].join("\n");

  const excessOf = (result: { meta: { errors: ValidationError[] } }) =>
    result.meta.errors.find((e) => e.code === "excess-args");

  it("marks a dropped null as a warning — nothing was lost", () => {
    const excess = excessOf(parse(REPRO, tableSchema));
    expect(excess).toBeDefined();
    expect(excess!.severity).toBe("warning");
  });

  it("keeps a dropped value an error — something the model wrote is not shown", () => {
    const excess = excessOf(
      parse('root = Table([Col("Owner", ["Ana", "Ben"])], "Draft")', tableSchema),
    );
    expect(excess).toBeDefined();
    expect(excess!.severity).toBeUndefined();
  });

  it("message distinguishes a dropped null from a dropped value", () => {
    const nullMsg = excessOf(parse(REPRO, tableSchema))!.message;
    const valueMsg = excessOf(
      parse('root = Table([Col("Owner", ["Ana", "Ben"])], "Draft")', tableSchema),
    )!.message;
    // The existing count phrasing stays intact in both
    expect(nullMsg).toContain("1 excess dropped");
    expect(valueMsg).toContain("1 excess dropped");
    // The dropped arg is named, so the two cases read differently
    expect(nullMsg).toContain("1 excess dropped: null");
    expect(valueMsg).toContain('1 excess dropped: "Draft"');
    expect(nullMsg).not.toEqual(valueMsg);
  });

  it("carries the dropped args so hosts can read them without re-parsing", () => {
    const nullExcess = excessOf(parse(REPRO, tableSchema))!;
    expect(nullExcess.dropped).toEqual([{ k: "Null" }]);

    const valueExcess = excessOf(
      parse('root = Table([Col("Owner", ["Ana", "Ben"])], "Draft")', tableSchema),
    )!;
    expect(valueExcess.dropped).toEqual([{ k: "Str", v: "Draft" }]);
  });

  it("renders the element in full when the dropped arg is null", () => {
    const result = parse(REPRO, tableSchema);
    expect(result.root).not.toBeNull();
    expect(result.root?.typeName).toBe("Stack");

    const children = result.root?.props?.children as any[];
    const table = children?.[0];
    expect(table?.typeName).toBe("Table");
    const columns = table?.props?.columns as any[];
    expect(columns).toHaveLength(2);
    expect(columns[0].props.label).toBe("Owner");
    expect(columns[0].props.values).toEqual(["Ana", "Ben"]);
    expect(columns[1].props.label).toBe("Task");
    expect(columns[1].props.values).toEqual(["Draft", "Review"]);
  });

  it('regression: the "2 excess dropped" phrasing survives', () => {
    const excess = errors('root = Title("hello", "extra", "more")').find(
      (e: { code: string }) => e.code === "excess-args",
    );
    expect(excess).toBeDefined();
    expect(excess!.message).toContain("2 excess dropped");
  });

  it("treats an unresolved placeholder as a real value, not a null", () => {
    // `Ph` is not a literal null — the program could not evaluate it
    const excess = excessOf(parse('root = Title("hello", missing)', schema))!;
    expect(excess.severity).toBeUndefined();
    expect(excess.dropped).toEqual([{ k: "Ph", n: "missing" }]);
  });

  it("treats a ref that resolves to null as null", () => {
    const excess = excessOf(parse('root = Title("hello", nil)\nnil = null', schema))!;
    expect(excess.severity).toBe("warning");
    expect(excess.dropped).toEqual([{ k: "Null" }]);
  });

  it("materializing the dropped args reports no extra errors", () => {
    // `Ghost` is unknown and `missing` unresolved — both only live in the
    // dropped arg, so neither may surface as an error of its own
    const errs = errors('root = Title("hello", Ghost("x"), missing)');
    expect(errs.map((e) => e.code)).toEqual(["excess-args"]);
    expect(errs[0]!.severity).toBeUndefined();
  });
});

// ── excess-args on library calls ──────────────────────────────────────────────

describe("excess-args on library calls", () => {
  /** `Title` plus a two-param library function, so a third arg is excess. */
  const fnSchema: ParamMap = new Map([["Title", { params: [{ name: "text", required: true }] }]]);
  fnSchema.callDefs = new Map([
    [
      "Format",
      {
        kind: "function",
        params: [
          { name: "value", required: true },
          { name: "label", required: false },
        ],
      },
    ],
  ]);

  const excessOf = (src: string) =>
    parse(src, fnSchema).meta.errors.find((e) => e.code === "excess-args");

  it("marks a dropped null as a warning", () => {
    const excess = excessOf('root = Title(@Format(25, "label", null))');
    expect(excess).toBeDefined();
    expect(excess!.severity).toBe("warning");
    expect(excess!.dropped).toEqual([{ k: "Null" }]);
  });

  it("keeps a dropped value an error and names it", () => {
    const excess = excessOf('root = Title(@Format(25, "label", 3))');
    expect(excess).toBeDefined();
    expect(excess!.severity).toBeUndefined();
    expect(excess!.dropped).toEqual([{ k: "Num", v: 3 }]);
    expect(excess!.message).toContain("1 excess dropped: 3");
  });
});

// ── unresolved references ────────────────────────────────────────────────────

describe("unresolved references", () => {
  it("tracks unresolved refs in meta.unresolved (one-shot)", () => {
    const result = parse("root = Stack([tbl])", schema);
    expect(result.meta.unresolved).toContain("tbl");
  });

  it("does not produce errors for unresolved refs", () => {
    const result = parse("root = Stack([tbl])", schema);
    expect(result.meta.errors).toHaveLength(0);
  });

  it("clears unresolved when ref is defined", () => {
    const result = parse('root = Stack([tbl])\ntbl = Title("hello")', schema);
    expect(result.meta.unresolved).toHaveLength(0);
  });
});

// ── unresolved references (streaming) ─────────────────────────────────────────

describe("unresolved references (streaming)", () => {
  it("tracks unresolved refs mid-stream without errors", () => {
    const parser = createStreamParser(schema);
    const midResult = parser.push("root = Stack([tbl])\n");
    expect(midResult.meta.unresolved).toContain("tbl");
    expect(midResult.meta.errors).toHaveLength(0);
  });

  it("resolves automatically when ref is defined in a later chunk", () => {
    const parser = createStreamParser(schema);
    parser.push("root = Stack([tbl])\n");
    const result = parser.push('tbl = Title("hello")\n');
    expect(result.meta.unresolved).toHaveLength(0);
  });

  it("keeps unresolved refs in meta.unresolved at end of stream", () => {
    const parser = createStreamParser(schema);
    parser.push("root = Stack([tbl])\n");
    const result = parser.getResult();
    expect(result.meta.unresolved).toContain("tbl");
    expect(result.meta.errors).toHaveLength(0);
  });
});

// ── existing error rules ──────────────────────────────────────────────────────

describe("existing errors carry type and code", () => {
  it("missing-required has correct shape", () => {
    const result = parse("root = Stack()", schema);
    expect(result.meta.errors).toHaveLength(1);
    expect(result.meta.errors[0]).toMatchObject({
      code: "missing-required",
      component: "Stack",
    });
  });

  it("null-required has correct shape", () => {
    const result = parse("root = Stack(null)", schema);
    expect(result.meta.errors).toHaveLength(1);
    expect(result.meta.errors[0]).toMatchObject({
      code: "null-required",
      component: "Stack",
    });
  });
});

// ── array null-dropping ─────────────────────────────────────────────────────

describe("array null-dropping", () => {
  it("drops unresolved refs from children arrays", () => {
    const result = parse('root = Stack([missing, t1])\nt1 = Title("ok")', schema);
    const children = result.root?.props?.children as any[];
    expect(children).toHaveLength(1);
    expect(children[0].typeName).toBe("Title");
  });

  it("drops invalid components (missing required props) from arrays", () => {
    const result = parse('root = Stack([bad, good])\nbad = Title()\ngood = Title("ok")', schema);
    const children = result.root?.props?.children as any[];
    expect(children).toHaveLength(1);
    expect(children[0].props.text).toBe("ok");
  });

  it("drops unknown components from arrays", () => {
    const result = parse('root = Stack([u, t1])\nu = Ghost("x")\nt1 = Title("ok")', schema);
    const children = result.root?.props?.children as any[];
    expect(children).toHaveLength(1);
    expect(children[0].typeName).toBe("Title");
  });

  it("preserves null literals in arrays", () => {
    const result = parse("root = Stack([null, null])", schema);
    const children = result.root?.props?.children as any[];
    expect(children).toEqual([null, null]);
  });

  it("streaming: unresolved refs fill in when defined later", () => {
    const sp = createStreamParser(schema);
    const p1 = sp.push('root = Stack([t1, t2])\nt1 = Title("first")\n');
    expect((p1.root?.props?.children as any[]).length).toBe(1);
    const p2 = sp.push('t2 = Title("second")\n');
    expect((p2.root?.props?.children as any[]).length).toBe(2);
  });
});

// ── orphaned statements ─────────────────────────────────────────────────────

describe("orphaned statements", () => {
  it("detects unreachable statements on complete parse", () => {
    const result = parse(
      'root = Stack([t1])\nt1 = Title("used")\norphan = Title("unused")',
      schema,
    );
    expect(result.meta.orphaned).toContain("orphan");
    expect(result.meta.orphaned).not.toContain("t1");
    expect(result.meta.orphaned).not.toContain("root");
  });

  it("no orphans when all statements are reachable", () => {
    const result = parse('root = Stack([t1, t2])\nt1 = Title("a")\nt2 = Title("b")', schema);
    expect(result.meta.orphaned).toHaveLength(0);
  });

  it("orphaned computed during streaming too", () => {
    const sp = createStreamParser(schema);
    // orphan is defined but not referenced from root
    const p1 = sp.push('root = Stack([t1])\nt1 = Title("a")\norphan = Title("stray")\n');
    expect(p1.meta.orphaned).toContain("orphan");
    expect(p1.meta.orphaned).not.toContain("t1");
  });

  it("detects multiple orphaned statements", () => {
    const result = parse(
      'root = Stack([t1])\nt1 = Title("used")\na = Title("x")\nb = Title("y")',
      schema,
    );
    expect(result.meta.orphaned).toContain("a");
    expect(result.meta.orphaned).toContain("b");
    expect(result.meta.orphaned).toHaveLength(2);
  });

  it("deeply nested refs are not orphaned", () => {
    const result = parse(
      'root = Stack([t1])\nt1 = Table([col], rows)\ncol = Title("Name")\nrows = [["Alice"]]',
      schema,
    );
    expect(result.meta.orphaned).toHaveLength(0);
  });
});

describe("markdown fences and multiline comments in strings", () => {
  it("preserves js markdown fences inside strings", () => {
    const code = 'root = Title("```js\\nconsole.log(\\"Hello World\\");\\n```")';
    const result = parse(code, schema);
    expect(result.meta.errors).toHaveLength(0);
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe('```js\nconsole.log("Hello World");\n```');
  });

  it("preserves python fenced code blocks inside strings", () => {
    const code = "root = Title(\"```python\\nprint('hi')\\n```\")";
    const result = parse(code, schema);
    expect(result.meta.errors).toHaveLength(0);
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe("```python\nprint('hi')\n```");
  });

  it("preserves // inside multiline strings", () => {
    const code = `root = Title("
Hello // World
https://example.com/
")`;
    const result = parse(code, schema);
    expect(result.meta.errors).toHaveLength(0);
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe("\nHello // World\nhttps://example.com/\n");
  });

  it("preserves # inside multiline strings", () => {
    const code = `root = Title("
Hello # World
https://example.com/
")`;
    const result = parse(code, schema);
    expect(result.meta.errors).toHaveLength(0);
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe("\nHello # World\nhttps://example.com/\n");
  });

  it("does not treat apostrophes as string delimiters when stripping fences", () => {
    const code = `Here's the code:

\`\`\`js
root = Title("hello")
\`\`\``;
    const result = parse(code, schema);
    expect(result.meta.errors).toHaveLength(0);
    expect(result.root).not.toBeNull();
    expect(result.root?.props.text).toBe("hello");
  });
});

// ── redefined statement IDs (parse vs stream) ───────────────────────────────

describe("redefined statement IDs", () => {
  const withNewline = `root = Stack([a])
a = Title("x")
a = Title("y")
`;
  const withoutNewline = `root = Stack([a])
a = Title("x")
a = Title("y")`;

  const titleText = (result: ReturnType<typeof parse>) => {
    const children = result.root?.props?.children as any[] | undefined;
    return children?.[0]?.props?.text as string | undefined;
  };

  const pushAll = (
    text: string,
    write: (sp: ReturnType<typeof createStreamParser>, text: string) => void,
  ) => {
    const sp = createStreamParser(schema);
    write(sp, text);
    return titleText(sp.getResult());
  };

  it("parse() last-wins with and without a trailing newline", () => {
    expect(titleText(parse(withNewline, schema))).toBe("y");
    expect(titleText(parse(withoutNewline, schema))).toBe("y");
  });

  it("stream parser last-wins for a single push, matching parse()", () => {
    expect(pushAll(withNewline, (sp, text) => sp.push(text))).toBe("y");
    expect(pushAll(withoutNewline, (sp, text) => sp.push(text))).toBe("y");
  });

  it("stream parser last-wins line-by-line and character-by-character", () => {
    expect(
      pushAll(withNewline, (sp, text) => {
        for (const line of text.split(/(?<=\n)/)) {
          if (line) sp.push(line);
        }
      }),
    ).toBe("y");
    expect(
      pushAll(withNewline, (sp, text) => {
        for (const ch of text) sp.push(ch);
      }),
    ).toBe("y");
    expect(
      pushAll(withoutNewline, (sp, text) => {
        for (const ch of text) sp.push(ch);
      }),
    ).toBe("y");
  });

  it("stream parser last-wins across a two-chunk split", () => {
    expect(
      pushAll("", (sp) => {
        sp.push(`root = Stack([a])\na = Title("x")\n`);
        sp.push(`a = Title("y")\n`);
      }),
    ).toBe("y");
    expect(
      pushAll("", (sp) => {
        sp.push(`root = Stack([a])\na = Title("x")\n`);
        sp.push(`a = Title("y")`);
      }),
    ).toBe("y");
  });

  it("stream parser last-wins via set(), matching the renderer path", () => {
    const sp = createStreamParser(schema);
    expect(titleText(sp.set(withoutNewline))).toBe("y");
  });

  it("does not let an incomplete pending redefinition clobber a completed statement", () => {
    const sp = createStreamParser(schema);
    sp.push(`root = Stack([a])\na = Title("x")\n`);
    expect(titleText(sp.push(`a = Title("y`))).toBe("x");
    expect(titleText(sp.push(`")\n`))).toBe("y");
  });
});
