import { describe, expect, it } from "vitest";
import {
  generateSystemPrompt,
  type CloudPromptOptions,
  type LibrarySpec,
  type PromptRule,
} from "../../index";

const CONFIG_MARKER = "]]>openui:config\n";

const CLOUD_CONFIG_KEYS = [
  "libraryVersion",
  "customComponents",
  "customActions",
  "openrouterProvider",
  "chatLibrary",
  "systemPromptOptions",
];

function parseBlock(emitted: string): Record<string, unknown> {
  expect(emitted.startsWith(CONFIG_MARKER)).toBe(true);
  const body = emitted.slice(CONFIG_MARKER.length);
  const firstLine = body.split("\n", 1)[0];
  return JSON.parse(firstLine);
}

const library = {
  root: "Card",
  schema: {
    $defs: {
      Card: {
        properties: {
          children: {
            type: "array",
            items: { anyOf: [{ $ref: "#/$defs/TextContent" }] },
          },
          title: { type: "string" },
        },
        required: ["children"],
        description: "Top-level container.",
      },
      TextContent: {
        properties: { text: { type: "string" } },
        required: ["text"],
      },
    },
  },
  componentGroups: [
    {
      name: "Content",
      components: ["TextContent"],
    },
  ],
} as unknown as LibrarySpec; // a spec without components, as Cloud stores it

describe("generateSystemPrompt — self-hosted", () => {
  const spec: LibrarySpec = {
    root: "Card",
    components: {
      Card: { signature: "Card(children: Component[])", description: "Root" },
    },
  };

  it("renders a local prompt from a library spec", () => {
    const prompt = generateSystemPrompt({ library: spec });
    expect(prompt).toContain("openui-lang");
    expect(prompt).toContain("Card(children: Component[])");
    expect(prompt.startsWith(CONFIG_MARKER)).toBe(false);
  });

  it("without tools, names no Query and no library component outside the spec", () => {
    const prompt = generateSystemPrompt({ library: spec, promptOptions: { bindings: true } });
    expect(prompt).toContain("IMPORTANT @Each rule");
    expect(prompt).not.toContain("Query");
    expect(prompt).not.toContain("Col(");
  });
});

describe("generateSystemPrompt({ cloud: true }) — sentinel", () => {
  it("starts with the byte-exact marker", () => {
    const out = generateSystemPrompt({ cloud: true });
    expect(out.slice(0, CONFIG_MARKER.length)).toBe(CONFIG_MARKER);
  });

  it("no library → JSON with only libraryVersion", () => {
    const config = parseBlock(generateSystemPrompt({ cloud: true }));
    expect(Object.keys(config)).toEqual(["libraryVersion"]);
    expect(config.libraryVersion).toBe("0.1.0");
  });

  it("emitted keys are a subset of Cloud config keys", () => {
    const config = parseBlock(generateSystemPrompt({ cloud: true, instructions: "Be terse." }));
    for (const key of Object.keys(config)) {
      expect(CLOUD_CONFIG_KEYS).toContain(key);
    }
  });

  it("appends extra prose after the block", () => {
    const out = generateSystemPrompt({ cloud: true, instructions: "Be terse." });
    const [sentinelLine, jsonLine, ...rest] = out.split("\n");
    expect(sentinelLine).toBe("]]>openui:config");
    expect(() => JSON.parse(jsonLine)).not.toThrow();
    expect(rest.join("\n")).toBe("Be terse.");
  });

  it("no instructions → sentinel + JSON only", () => {
    expect(generateSystemPrompt({ cloud: true }).split("\n")).toHaveLength(2);
  });
});

describe("generateSystemPrompt({ cloud: true, library })", () => {
  it("emits the library under chatLibrary, dropping components", () => {
    const specJson = {
      ...library,
      components: {
        Card: { signature: "Card(children: (TextContent)[], title?: string)" },
      },
    };
    const config = parseBlock(generateSystemPrompt({ cloud: true, library: specJson }));
    expect((config.chatLibrary as Record<string, unknown>).components).toBeUndefined();
    expect(config.chatLibrary).toEqual(library);
    expect(Object.keys(config)).toEqual(["chatLibrary"]);
  });

  it("systemPromptOptions rides as a sibling key", () => {
    const config = parseBlock(
      generateSystemPrompt({
        cloud: true,
        library,
        promptOptions: { preamble: "You generate UI for Acme." },
      }),
    );
    expect(Object.keys(config)).toEqual(["chatLibrary", "systemPromptOptions"]);
    expect(config.systemPromptOptions).toEqual({ preamble: "You generate UI for Acme." });
  });

  it("strips Cloud-unsupported prompt flags from the wire", () => {
    const config = parseBlock(
      generateSystemPrompt({
        cloud: true,
        library,
        promptOptions: {
          preamble: "Acme.",
          editMode: true,
          tools: ["search"],
        } as CloudPromptOptions,
      }),
    );
    expect(config.systemPromptOptions).toEqual({ preamble: "Acme." });
  });

  it("moves a spec's own promptOptions (openui generate --spec) to systemPromptOptions", () => {
    const config = parseBlock(
      generateSystemPrompt({
        cloud: true,
        library: {
          ...library,
          promptOptions: { preamble: "Acme.", bindings: true },
        } as LibrarySpec,
      }),
    );
    expect(config.chatLibrary).toEqual(library);
    expect(config.systemPromptOptions).toEqual({ preamble: "Acme." });
  });

  it("the same promptOptions in both the spec and the option is fine", () => {
    const config = parseBlock(
      generateSystemPrompt({
        cloud: true,
        library: {
          ...library,
          promptOptions: { preamble: "A.", bindings: true },
        } as LibrarySpec,
        promptOptions: { preamble: "A." },
      }),
    );
    expect(config.systemPromptOptions).toEqual({ preamble: "A." });
  });

  it("different promptOptions in the spec and the option throws", () => {
    expect(() =>
      generateSystemPrompt({
        cloud: true,
        library: { ...library, promptOptions: { preamble: "A." } } as LibrarySpec,
        promptOptions: { preamble: "B." },
      }),
    ).toThrowError(/Different promptOptions cannot be set/);
  });

  it("promptOptions without a library throws", () => {
    expect(() =>
      generateSystemPrompt({
        cloud: true,
        promptOptions: { preamble: "Nope." },
      }),
    ).toThrowError(/promptOptions requires a library/);
  });

  it("invalid library throws with every issue", () => {
    const broken: LibrarySpec = {
      root: "Missing",
      components: {},
      schema: {
        $defs: {
          Card: {
            properties: { body: { $ref: "#/$defs/Nope" } },
            required: ["ghost"],
          },
        },
      },
    };
    expect(() => generateSystemPrompt({ cloud: true, library: broken })).toThrowError(
      /Invalid library/,
    );
    expect(() => generateSystemPrompt({ cloud: true, library: broken })).toThrowError(
      /Root component "Missing"/,
    );
    expect(() => generateSystemPrompt({ cloud: true, library: broken })).toThrowError(
      /Unresolvable \$ref "#\/\$defs\/Nope"/,
    );
    expect(() => generateSystemPrompt({ cloud: true, library: broken })).toThrowError(
      /required property "ghost"/,
    );
  });
});

describe("generateSystemPrompt with prompt options inside the spec", () => {
  const library = {
    root: "Card",
    components: { Card: { signature: "Card(title: string)" } },
  };
  const promptOptions = { preamble: "You build cards.", additionalRules: ["Keep titles short."] };

  it("uses the spec's own prompt options, as the CLI writes them", () => {
    const fromSpec = generateSystemPrompt({ library: { ...library, promptOptions } as never });
    expect(fromSpec).toContain("You build cards.");
    expect(fromSpec).toContain("Keep titles short.");
    expect(fromSpec).toBe(generateSystemPrompt({ library, promptOptions }));
  });

  it("lets promptOptions override the spec's options key by key", () => {
    const prompt = generateSystemPrompt({
      library: { ...library, promptOptions } as never,
      promptOptions: { preamble: "You build reports." },
    });
    expect(prompt).toContain("You build reports.");
    expect(prompt).not.toContain("You build cards.");
    expect(prompt).toContain("Keep titles short.");
  });

  it("appends instructions after the prompt", () => {
    const prompt = generateSystemPrompt({ library, promptOptions });
    expect(generateSystemPrompt({ library, promptOptions, instructions: "Write in French." })).toBe(
      `${prompt}\n\nWrite in French.`,
    );
    expect(generateSystemPrompt({ library, promptOptions, instructions: "" })).toBe(prompt);
  });
});

describe("generateSystemPrompt — notes and rules that assume a feature", () => {
  const base: LibrarySpec = {
    root: "Card",
    components: {
      Card: { signature: "Card(children: Component[])", description: "Root" },
      TextContent: { signature: "TextContent(text: string)" },
    },
  };

  const withNotes = (notes: unknown[]): LibrarySpec =>
    ({
      ...base,
      componentGroups: [{ name: "Content", components: ["TextContent"], notes }],
    }) as LibrarySpec;

  it("keeps a plain string note regardless of flags", () => {
    const spec = withNotes(["Always label the block."]);
    expect(generateSystemPrompt({ library: spec })).toContain("Always label the block.");
    expect(
      generateSystemPrompt({ library: spec, promptOptions: { toolCalls: true, bindings: true } }),
    ).toContain("Always label the block.");
  });

  it("drops a note whose required feature is off, and keeps it when on", () => {
    const spec = withNotes([{ text: "Bind $days to the filter.", requires: "bindings" }]);
    const off = generateSystemPrompt({ library: spec });
    expect(off).not.toContain("Bind $days to the filter.");
    const on = generateSystemPrompt({ library: spec, promptOptions: { bindings: true } });
    expect(on).toContain("Bind $days to the filter.");
  });

  it("prints a note only when every required feature is on", () => {
    const spec = withNotes([
      { text: "Run the query, then bind its rows.", requires: ["toolCalls", "bindings"] },
    ]);
    // bindings alone: toolCalls stays off (it defaults to whether tools exist).
    expect(
      generateSystemPrompt({ library: spec, promptOptions: { bindings: true } }),
    ).not.toContain("Run the query, then bind its rows.");
    expect(
      generateSystemPrompt({ library: spec, promptOptions: { toolCalls: true, bindings: true } }),
    ).toContain("Run the query, then bind its rows.");
  });

  it("applies the same rule to additionalRules", () => {
    const rule: PromptRule = { text: "Refresh with @Run(mutation).", requires: "toolCalls" };
    const off = generateSystemPrompt({ library: base, promptOptions: { additionalRules: [rule] } });
    expect(off).not.toContain("Refresh with @Run(mutation).");
    const on = generateSystemPrompt({
      library: base,
      promptOptions: { toolCalls: true, additionalRules: [rule] },
    });
    expect(on).toContain("- Refresh with @Run(mutation).");
  });

  it("a static prompt carries no guidance for features it does not describe", () => {
    const spec = withNotes([
      "Always label the block.",
      { text: "Bind $days to the filter.", requires: "bindings" },
      { text: "Use @Count on the rows.", requires: "builtinFunctions" },
    ]);
    const prompt = generateSystemPrompt({ library: spec });
    expect(prompt).toContain("Always label the block.");
    expect(prompt).not.toContain("Bind $days to the filter.");
    expect(prompt).not.toContain("Use @Count on the rows.");
  });
});
