// @vitest-environment jsdom
//
// The bundle-condition regression test. The first live demo run crashed with
// "crypto-browserify .randomUUID is not a function": Turbopack shims
// `node:crypto` in the client bundle, and that shim has no randomUUID. Under
// plain Node (where the unit tests run) the import works, so the suite was
// green while the browser path crashed. This file reproduces the bundle
// condition: node:crypto resolves, but randomUUID is not a function.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:crypto", () => ({ randomUUID: undefined }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("textToImage in a browser-like bundle", () => {
  it("does not depend on node:crypto.randomUUID", async () => {
    const { textToImage } = await import("../text-to-image");
    const settled = textToImage({ prompt: "a single sheep standing in a green meadow" }).then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    await vi.advanceTimersByTimeAsync(4_000);
    const result = await settled;

    expect(result.ok).toBe(true);
    if (!result.ok) throw result.error;
    expect(result.value.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("still rejects unusable prompts without touching node:crypto", async () => {
    const { textToImage } = await import("../text-to-image");
    const settled = textToImage({ prompt: "x" }).then(
      () => ({ ok: true as const }),
      (error: unknown) => ({ ok: false as const, error }),
    );
    await vi.advanceTimersByTimeAsync(4_000);
    const result = await settled;
    expect(result.ok).toBe(false);
  });
});
