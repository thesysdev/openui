// Generates and verifies full system prompt parity fixtures from `@openuidev/lang-core`
// so `packages/py-server`'s `generate_system_prompt` stays byte-for-byte identical to TypeScript.
//
// Usage: node scripts/sync-python-prompt-parity.mjs [--check]
//   --check  changes nothing; exits 1 when prompt_parity.json differs from @openuidev/lang-core.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const langCoreDist = new URL("packages/lang-core/dist/index.mjs", root);
const fixtureUrl = new URL("packages/py-server/tests/fixtures/prompt_parity.json", root);

if (!existsSync(langCoreDist)) {
  console.error(
    "Missing packages/lang-core/dist/index.mjs. Run `pnpm --filter @openuidev/lang-core build` first.",
  );
  process.exit(1);
}

const { generateSystemPrompt } = await import(langCoreDist.href);

const CASES = [
  {
    name: "minimal",
    library: {
      root: "Card",
      components: {
        Card: { signature: "Card(title: string)", description: "A card" },
      },
      schema: {
        $defs: {
          Card: {
            type: "object",
            properties: { title: { type: "string" } },
            required: ["title"],
          },
        },
      },
    },
  },
  {
    name: "generated_cloud_template",
    library_file: "templates/openui-cloud/src/generated/spec.json",
  },
  {
    name: "tools_and_options",
    library: {
      root: "Stack",
      components: {
        Stack: {
          signature: 'Stack(children: Card[], gap?: "s" | "m" = "m")',
          description: "Vertical stack",
        },
        Card: {
          signature:
            "Card(title: string, fmt?: Format, action?: ActionExpression, " +
            "share?: @OpenUrl | @ToAssistant, val?: $binding<string>)",
          description: "A card",
        },
        Extra: { signature: "Extra(x: number)" },
      },
      componentGroups: [
        {
          name: "Layout",
          components: ["Stack", "Card"],
          notes: ["Always use Stack at root."],
        },
      ],
      functions: {
        Percent: { signature: "Percent(n: number) → string", description: "As percent" },
      },
      actions: {
        Copy: { signature: "Copy(text: string)", description: "Copy text" },
      },
      promptOptions: {
        preamble: "Spec preamble.",
        additionalRules: ["Spec rule."],
      },
      schema: {
        properties: { Stack: {}, Card: {}, Extra: {} },
        actions: { Copy: {} },
        $defs: {
          Stack: { type: "object" },
          Card: { type: "object" },
          Extra: { type: "object" },
          ActionExpression: { type: "object" },
          OpenUrl: { type: "object" },
          ToAssistant: { type: "object" },
          Copy: { type: "object" },
          __schema0: { type: "string" },
          Format: {
            type: "object",
            properties: {
              kind: { enum: ["currency", "percent"] },
              decimals: { type: "integer", default: 2 },
              prefix: { type: ["string", "null"] },
              tags: {
                type: "array",
                items: { anyOf: [{ type: "string" }, { type: "number" }] },
              },
              meta: { type: "object", additionalProperties: { type: "number" } },
              action: { $ref: "#/$defs/OpenUrl" },
              self: { $ref: "#/$defs/__schema0" },
              tag: { const: "v1" },
            },
            required: ["kind", "decimals"],
          },
        },
      },
    },
    promptOptions: {
      preamble: "Custom preamble.",
      tools: [
        "simple_tool",
        {
          name: "get_sales",
          description: "Fetch sales rows",
          inputSchema: {
            type: "object",
            properties: {
              region: { type: "string", enum: ["us", "eu"] },
              limit: { type: "integer" },
            },
            required: ["region"],
          },
          outputSchema: {
            type: "object",
            properties: {
              total: { type: "number" },
              rows: {
                type: "array",
                items: {
                  type: "object",
                  properties: { name: { type: "string" } },
                  required: ["name"],
                },
              },
            },
          },
        },
        {
          name: "ping",
          inputSchema: {},
          outputSchema: {},
        },
      ],
      examples: ['root = Stack([Card("Hi")])'],
      toolExamples: ['data = Query("get_sales", {region: "us"}, {total: 0, rows: []})'],
      editMode: true,
      inlineMode: true,
      additionalRules: ["Be concise."],
    },
    instructions: "Answer in English.",
  },
  {
    name: "custom_without_builtins",
    library: {
      root: "Box",
      components: { Box: { signature: "Box(label: string)" } },
      functions: { Foo: { signature: "Foo(x: string)" } },
      actions: { Bar: { signature: "Bar(id: string)", description: "Run bar" } },
    },
  },
];

const generated = {
  _about:
    "Full system prompt outputs from @openuidev/lang-core's generateSystemPrompt. " +
    "Regenerate with `pnpm --filter @openuidev/lang-core build && node scripts/sync-python-prompt-parity.mjs`.",
  cases: CASES.map((entry) => {
    const library = entry.library_file
      ? JSON.parse(readFileSync(new URL(entry.library_file, root), "utf8"))
      : entry.library;
    const expected = generateSystemPrompt({
      library,
      ...(entry.promptOptions ? { promptOptions: entry.promptOptions } : {}),
      ...(entry.instructions ? { instructions: entry.instructions } : {}),
    });
    return { ...entry, expected };
  }),
};

const serialized = `${JSON.stringify(generated, null, 2)}\n`;
const check = process.argv.includes("--check");

if (check) {
  const current = existsSync(fixtureUrl) ? readFileSync(fixtureUrl, "utf8") : "";
  if (current !== serialized) {
    console.error(
      "packages/py-server/tests/fixtures/prompt_parity.json is out of date with @openuidev/lang-core.\n" +
        "Run `pnpm --filter @openuidev/lang-core build && node scripts/sync-python-prompt-parity.mjs` " +
        "and update packages/py-server/src/openui_server/core/prompt.py if needed.",
    );
    process.exit(1);
  }
  console.log(`prompt_parity.json is up to date (${generated.cases.length} cases).`);
} else {
  writeFileSync(fixtureUrl, serialized);
  console.log(`Wrote packages/py-server/tests/fixtures/prompt_parity.json (${generated.cases.length} cases).`);
}
