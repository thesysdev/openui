// @vitest-environment jsdom
//
// The illustrate tool's provider contract. A provider swap must be able to
// replace the generator without changing anything downstream, so what the
// tool returns is pinned here: a URL Image() can render — http(s) or data:,
// both accepted by mediaUrl() since #1766 — with a descriptive alt that
// names what the picture actually is (never a silent mismatch).
//
// The asset test is a regression pin on committed example content, not a
// TDD case: it exists so the PR cannot ship with the image missing or swapped.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { illustrate, illustrateArgsSchema, mockAnimalPopulation } from "../tools";

const PROMPT = "a single sheep standing in a green meadow, soft daylight";
const PUBLIC_DIR = join(import.meta.dirname, "..", "..", "..", "public");

beforeEach(() => {
  vi.useFakeTimers();
  vi.unstubAllEnvs();
});

afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function runMocked<T>(promise: Promise<T>) {
  // The default provider has no artificial delay (it is procedural), but the
  // openai provider does; under fake timers the test fast-forwards instead of
  // waiting, so both stay safe against future timing changes.
  const settled = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  return settled;
}

describe("illustrate — default (svg) provider", () => {
  it("returns a data: URL that Image() renders", async () => {
    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.url).toMatch(/^data:image\/svg\+xml/);
  });

  it("names the schematic honestly in the alt text and stays tied to the request", async () => {
    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.alt).toContain("schematic");
    expect(result.value.alt).toContain(PROMPT);
  });

  it("rejects an unusable prompt argument", async () => {
    const result = await runMocked(illustrate({ prompt: "x" }));
    expect(result.ok).toBe(false);
  });

  it("rejects an argument set the output schema could not describe", () => {
    expect(() => illustrateArgsSchema.parse({ prompt: 42 })).toThrow();
  });
});

describe("illustrate — provider selection", () => {
  it("falls back to the no-provider image when openai is selected without a key", async () => {
    vi.stubEnv("ILLUSTRATE_PROVIDER", "openai");
    delete process.env.OPENAI_API_KEY;

    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.url).toMatch(/^data:image\/svg\+xml/);
    expect(result.value.alt).toContain("No image provider");
  });

  it("treats an unknown provider name as the default", async () => {
    vi.stubEnv("ILLUSTRATE_PROVIDER", "typo");

    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.url).toMatch(/^data:image\/svg\+xml/);
  });

  it("an explicit svg selection runs the same procedural generator as the default", async () => {
    vi.stubEnv("ILLUSTRATE_PROVIDER", "svg");

    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.url).toMatch(/^data:image\/svg\+xml/);
  });
});

describe("mockAnimalPopulation", () => {
  it("returns the per-person ratio derived from the two counts", async () => {
    const result = await runMocked(mockAnimalPopulation({ country: "new zealand" }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.animalMillions).toBe(23.6);
    expect(result.value.peopleMillions).toBe(5.3);
    // 23.6 / 5.3 = 4.45…, rounded to one decimal by the tool.
    expect(result.value.perPerson).toBe(4.5);
    expect(result.value.source).toContain("Stats NZ");
  });
});

describe("the committed placeholder asset (regression pin)", () => {
  it("is a real 512x512 PNG in public/", () => {
    const file = readFileSync(join(PUBLIC_DIR, "sheep-box.png"));

    // PNG signature.
    expect(
      file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).toBe(true);
    // IHDR width/height at bytes 16..23 (big-endian).
    expect(file.readUInt32BE(16)).toBe(512);
    expect(file.readUInt32BE(20)).toBe(512);
  });
});
