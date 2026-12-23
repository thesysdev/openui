import { describe, expect, it } from "vitest";

import { listedSourceKey } from "../ListedSources";

describe("listedSourceKey", () => {
  it("distinguishes sibling entries that share a URL", () => {
    const sources = [
      { title: "Section A", url: "https://example.com/guide" },
      { title: "Section B", url: "https://example.com/guide" },
    ];
    const keys = sources.map((item, index) => listedSourceKey(item, index));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("distinguishes sibling entries with empty or missing URLs", () => {
    const sources = [{ url: "" }, { url: "" }, { url: undefined }];
    const keys = sources.map((item, index) => listedSourceKey(item, index));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("stays stable for the same entry across renders", () => {
    const item = { url: "https://example.com/guide" };
    expect(listedSourceKey(item, 3)).toBe(listedSourceKey(item, 3));
  });
});
