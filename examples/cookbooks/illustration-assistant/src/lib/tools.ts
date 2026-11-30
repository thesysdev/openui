import { z } from "zod/v4";
import { textToImage } from "./text-to-image";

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

// The OpenUI tool adapter over the mock text-to-image client. The tool
// contract the program sees is {url, alt} (the output schema above); the
// client underneath is the seam a real backend swaps into — see
// src/lib/text-to-image.ts.
//
// The URL is absolute on purpose: intelligent-ui's Photo runs src through
// webUrl(), which accepts only absolute http(s). A relative path, or a data:
// URI, silently renders the empty placeholder instead of the image.
export async function mockIllustrate(args: Record<string, unknown>): Promise<IllustrateResult> {
  const parsed = illustrateArgsSchema.parse(args);
  const image = await textToImage({ prompt: parsed.prompt });
  return { url: image.url, alt: image.alt };
}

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
