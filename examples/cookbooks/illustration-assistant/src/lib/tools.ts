import { z } from "zod/v4";

// ---------------------------------------------------------------------------
// The tools a generated program can call with Query(). Each is a host-side
// async function. The JSON schemas below are what the model sees in the system
// prompt, so the node it writes has the shape the function returns.
//
// Two different kinds of result on purpose: an illustration comes back as a
// URL the program renders with Image(); figures come back as numbers the
// program charts. In one answer they are simply two more typed nodes.
// ---------------------------------------------------------------------------

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// ── illustrate ──────────────────────────────────────────────────────────────

export const illustrateArgsSchema = z.object({
  prompt: z.string().min(3).describe("What to depict, e.g. 'a sheep in a meadow'"),
});

export const illustrateToolSpec = {
  name: "illustrate" as const,
  description:
    "Draw one illustration of something the answer is explaining. Returns a URL to render with Image().",
  inputSchema: {
    type: "object",
    properties: {
      prompt: {
        type: "string",
        description:
          "A concrete visual description of one subject, e.g. 'a single sheep standing in a green meadow, soft daylight'. Not a sentence about the answer.",
      },
    },
    required: ["prompt"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      url: { type: "string", description: "Image URL to pass to Image()" },
      alt: { type: "string", description: "Accessible description of the image" },
    },
    required: ["url", "alt"],
  },
};

export type IllustrateResult = { url: string; alt: string };

// Provider selection: ILLUSTRATE_PROVIDER selects which generator runs —
// "svg" (default) or "openai" (OpenAI Images API, needs OPENAI_API_KEY).
// Each provider declares its own prerequisite; a selected provider whose
// prerequisite is missing returns the shared "no image provider" fallback
// image, so every path is reachable and testable. An SVG generator needs
// no key, which is why it is the default: the example runs out of the box.

type IllustrateProvider = {
  /** Which generator, surfaced in the alt text so the demo stays honest. */
  name: string;
  /** What this provider needs; if unset, it can always run. */
  requiresEnv?: string;
  /** The generation function once the prerequisite is satisfied. */
  generate: (prompt: string) => Promise<{ url: string; alt: string }>;
};

const svgPlaceholder: IllustrateProvider = {
  name: "svg-illustrator",
  async generate(prompt) {
    // A deterministic procedural illustration: labelled honestly as a
    // schematic, not a generated picture. Swapping in a richer generator
    // means replacing this one function.
    const text = encodeURIComponent(prompt.slice(0, 60));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="340" viewBox="0 0 512 340">
  <rect width="512" height="340" fill="#e7f0e4"/>
  <ellipse cx="256" cy="290" rx="220" ry="42" fill="#b7d7b2"/>
  <rect x="196" y="150" width="120" height="140" rx="6" fill="#f4f4f2" stroke="#9aa5a0" stroke-width="3"/>
  <text x="256" y="230" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#4a4a46">schematic illustration</text>
  <text x="256" y="256" text-anchor="middle" font-family="sans-serif" font-size="12" fill="#6a6a66">${prompt.slice(0, 40)}</text>
</svg>`;
    return {
      url: `data:image/svg+xml;charset=utf-8,${text === "" ? "" : encodeURIComponent(svg)}`,
      alt: `A procedural SVG schematic standing in for a generated illustration of: ${prompt}.`,
    };
  },
};

const openAIImages: IllustrateProvider = {
  name: "openai-images",
  requiresEnv: "OPENAI_API_KEY",
  async generate(prompt) {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI();
    const result = await client.images.generate({
      model: process.env.OPENAI_IMAGE_MODEL ?? "gpt-image-1",
      prompt,
      size: "1024x1024",
    });
    const datum = result.data?.[0];
    const url =
      (datum?.url ?? (datum as { b64_json?: string } | undefined)?.b64_json)
        ? `data:image/png;base64,${(datum as unknown as { b64_json: string }).b64_json}`
        : (datum as unknown as { url: string }).url;
    return { url: url!, alt: `An OpenAI-generated illustration of: ${prompt}.` };
  },
};

const noProviderFallback = {
  url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="340"><rect width="512" height="340" fill="#f0f0ee"/><text x="256" y="170" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#666">no image provider available</text></svg>`,
  )}`,
  alt: "No image provider is available for this deployment; configure ILLUSTRATE_PROVIDER.",
};

const providers: Record<string, IllustrateProvider> = {
  svg: svgPlaceholder,
  openai: openAIImages,
};

const providerName = () => {
  const wanted = (process.env.ILLUSTRATE_PROVIDER ?? "svg").trim().toLowerCase();
  return wanted in providers ? wanted : "svg";
};

// The tool adapter over the selected provider. The tool contract the program
// sees is {url, alt} (the output schema above); the provider underneath is
// the seam a different generator swaps into — see ILLUSTRATE_PROVIDER here
// and src/lib/text-to-image.ts for the previous mock-only history.
//
// The URL is http(s) or data: — intelligent-ui's Photo runs src through
// mediaUrl(), which accepts both (since #1766). Relative paths stay rejected.
export async function illustrate(args: Record<string, unknown>): Promise<IllustrateResult> {
  const parsed = illustrateArgsSchema.parse(args);
  const provider = providers[providerName()]!;
  const prerequisite = provider.requiresEnv;
  if (prerequisite && !process.env[prerequisite]) return noProviderFallback;
  return provider.generate(parsed.prompt);
}

/** @deprecated Kept for the existing tests and the one-release transition. */
export const mockIllustrate = illustrate;

// ── animalPopulation ────────────────────────────────────────────────────────

export const populationArgsSchema = z.object({
  country: z.enum(["new zealand", "australia"]).default("new zealand"),
});

export const populationToolSpec = {
  name: "animalPopulation" as const,
  description:
    "How many farmed or wild animals a country has, against how many people live there. Use it for any 'how many X compared to people' answer.",
  inputSchema: {
    type: "object",
    properties: {
      country: {
        type: "string",
        enum: ["new zealand", "australia"],
        description: "Which country. Default: new zealand.",
      },
    },
    required: [],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      country: { type: "string", description: "Country name, for a heading" },
      animal: { type: "string", description: "Plural animal name, e.g. 'sheep'" },
      animalMillions: { type: "number", description: "Animal count, in millions" },
      peopleMillions: { type: "number", description: "Resident population, in millions" },
      perPerson: { type: "number", description: "Animals per person, one decimal" },
      peakMillions: { type: "number", description: "Record animal count, in millions" },
      peakYear: { type: "number", description: "Year of the record count" },
      year: { type: "number", description: "Year these figures are for" },
      source: { type: "string", description: "Where the figures come from" },
    },
    required: [
      "country",
      "animal",
      "animalMillions",
      "peopleMillions",
      "perPerson",
      "peakMillions",
      "peakYear",
      "year",
      "source",
    ],
  },
};

export type PopulationResult = {
  country: string;
  animal: string;
  animalMillions: number;
  peopleMillions: number;
  perPerson: number;
  peakMillions: number;
  peakYear: number;
  year: number;
  source: string;
};

const FIGURES: Record<string, Omit<PopulationResult, "perPerson">> = {
  "new zealand": {
    country: "New Zealand",
    animal: "sheep",
    animalMillions: 23.6,
    peopleMillions: 5.3,
    peakMillions: 70.3,
    peakYear: 1982,
    year: 2024,
    source: "Stats NZ, Agricultural Production Survey",
  },
  australia: {
    country: "Australia",
    animal: "kangaroos",
    animalMillions: 35.2,
    peopleMillions: 27.4,
    peakMillions: 45.2,
    peakYear: 2018,
    year: 2024,
    source: "Australian Government, DCCEEW kangaroo surveys",
  },
};

// Mock backend: figures baked in from the two statistical agencies above. A
// real backend would query their open-data APIs; the shape it returns is what
// the program is written against, so swapping it changes nothing downstream.
export async function mockAnimalPopulation(
  args: Record<string, unknown>,
): Promise<PopulationResult> {
  const { country } = populationArgsSchema.parse(args);
  await sleep(900);
  const figures = FIGURES[country]!;
  return {
    ...figures,
    perPerson: Math.round((figures.animalMillions / figures.peopleMillions) * 10) / 10,
  };
}
