// @vitest-environment jsdom
//
// The mock text-to-image CLIENT — the logic the demo exists to ship. In a real
// deployment `textToImage()` is the seam where a real generator (DALL·E,
// SD-XL, whatever) is wired in; everything here models that call honestly:
//
//   request { prompt } -> validate -> simulate generation -> response
//
// The raster is the one canned part (one author-drawn placeholder). The CALL
// is not: the mock validates the request, gives the call an identity, holds
// for a plausible generation time, and answers with the same response shape a
// real backend would give. These tests pin that behavior so swapping in a real
// backend means replacing one function's body, not hunting scattered logic.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PROMPT = "a single sheep standing in a green meadow, soft daylight";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function runMocked<T>(promise: Promise<T>) {
  const settled = promise.then(
    (value) => ({ ok: true as const, value }),
    (error: unknown) => ({ ok: false as const, error }),
  );
  await vi.advanceTimersByTimeAsync(4_000);
  return settled;
}

describe("textToImage", () => {
  it("answers with a full generation response, not just a URL", async () => {
    const { textToImage } = await import("../text-to-image");
    const result = await runMocked(textToImage({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    const image = result.value;
    // A real provider answers with an artifact id, the model that ran, the
    // prompt it ran on, an accessible URL and an accessibility description.
    expect(image.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(image.model).toBe("mock-text-to-image");
    expect(image.prompt).toBe(PROMPT);
    expect(image.url).toMatch(/^https?:\/\/.+\/sheep-box\.png$/);
    expect(image.alt.length).toBeGreaterThan(0);
  });

  it("gives every call its own request id", async () => {
    const { textToImage } = await import("../text-to-image");
    const first = await runMocked(textToImage({ prompt: PROMPT }));
    const second = await runMocked(textToImage({ prompt: PROMPT }));

    if (!first.ok || !second.ok) throw new Error("calls failed");
    expect(first.value.id).not.toBe(second.value.id);
    // …while the generated artifact is deterministic: the same prompt always
    // yields the same placeholder and description, the way a seeded real
    // generator reproduces its output.
    expect(second.value.url).toBe(first.value.url);
    expect(second.value.alt).toBe(first.value.alt);
  });

  it("binds the artifact to the request: the description carries the prompt", async () => {
    const { textToImage } = await import("../text-to-image");
    const sheep = await runMocked(
      textToImage({ prompt: "a single sheep standing in a green meadow" }),
    );
    const kangaroo = await runMocked(
      textToImage({ prompt: "a red kangaroo standing in dry grassland" }),
    );

    if (!sheep.ok || !kangaroo.ok) throw new Error("calls failed");
    expect(sheep.value.alt).toContain("sheep");
    expect(kangaroo.value.alt).toContain("kangaroo");
    expect(sheep.value.alt).not.toBe(kangaroo.value.alt);
  });

  it("takes plausible generation time — the pending state the demo shows", async () => {
    vi.useRealTimers();
    const { textToImage } = await import("../text-to-image");
    // Same delay the demo observers as the sheep pending -> resolved swap.
    vi.spyOn(globalThis, "setTimeout");
    const started = Date.now();
    const image = await textToImage({ prompt: PROMPT });
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(2_000);
    expect(image.alt).toBeTruthy();
  });

  it("rejects an unusable prompt with a typed error, like a real API", async () => {
    const { textToImage, MockTextToImageError } = await import("../text-to-image");
    const result = await runMocked(textToImage({ prompt: "x" }));

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected failure");
    expect(result.error).toBeInstanceOf(MockTextToImageError);
    expect((result.error as Error).message).toMatch(/prompt/i);
  });
});

describe("illustrate (the tool adapter over the providers)", () => {
  it("returns exactly the tool contract: url and alt", async () => {
    const { illustrate } = await import("../tools");
    const result = await runMocked(illustrate({ prompt: PROMPT }));

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(Object.keys(result.value).sort()).toEqual(["alt", "url"]);
    // The default provider is procedural: a data: SVG that mediaUrl() accepts.
    expect(result.value.url).toMatch(/^data:image\/svg\+xml/);
  });

  it("propagates the argument validation error", async () => {
    const { illustrate } = await import("../tools");
    const result = await runMocked(illustrate({ prompt: "" }));
    expect(result.ok).toBe(false);
  });
});
