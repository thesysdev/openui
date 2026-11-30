// @vitest-environment jsdom
//
// The mock tools' output contract. A real backend swap must be able to replace
// these functions without changing anything downstream, so what they return is
// pinned here: the illustration tool must give an ABSOLUTE http(s) URL (Image()
// renders nothing for anything else — the placeholder-empty gotcha in the
// README) and a descriptive alt of the placeholder scene it actually serves.
//
// The asset test is a regression pin on committed example content, not a TDD
// case: it exists so the PR cannot ship with the image missing or swapped.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mockAnimalPopulation, mockIllustrate } from "../tools";

const PROMPT = "a single sheep standing in a green meadow, soft daylight";
const PUBLIC_DIR = join(import.meta.dirname, "..", "..", "..", "public");

beforeEach(() => {
  vi.useFakeTimers();
});

afterAll(() => {
  vi.useRealTimers();
});

async function runMocked<T>(promise: Promise<T>) {
  // The mock's artificial delay stands in for real generation time; under
  // fake timers the test fast-forwards through it instead of waiting.
  const settled = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  return settled;
}

describe("mockIllustrate", () => {
  it("returns an absolute http(s) URL to the placeholder image", async () => {
    const result = await runMocked(mockIllustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.url).toMatch(/^https?:\/\/.+\/sheep-box\.png$/);
    // The origin is configurable; the shipped default is the local dev origin.
    expect(result.value.url).toContain("127.0.0.1:3131");
  });

  it("describes the placeholder scene it actually serves, not the request alone", async () => {
    const result = await runMocked(mockIllustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    const alt = result.value.alt;
    // The picture is a box standing in for the requested subject…
    expect(alt).toContain("box");
    // …in a meadow…
    expect(alt).toContain("meadow");
    // …and stays tied to the request that produced it.
    expect(alt).toContain(PROMPT);
  });

  it("rejects an unusable prompt argument", async () => {
    const result = await runMocked(mockIllustrate({ prompt: "x" }));
    expect(result.ok).toBe(false);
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
    expect(file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
    // IHDR width/height at bytes 16..23 (big-endian).
    expect(file.readUInt32BE(16)).toBe(512);
    expect(file.readUInt32BE(20)).toBe(512);
  });
});
