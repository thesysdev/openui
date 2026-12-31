// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListedSources } from "../ListedSources";
import type { SourceWithFavicon } from "../SourceContext";

let container: HTMLDivElement;
let root: Root;
let errorSpy: ReturnType<typeof vi.spyOn>;

const makeSources = (urls: (string | undefined)[]): SourceWithFavicon[] =>
  urls.map((url, index) => ({
    title: `Section ${index + 1}`,
    sourceName: "Docs",
    ...(url === undefined ? {} : { url }),
    faviconUrl: "",
  }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  errorSpy.mockRestore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ListedSources keys", () => {
  it("does not warn about duplicate keys when sources repeat the same URL", () => {
    const sources = makeSources([
      "https://example.com/guide",
      "https://example.com/guide",
    ]);
    act(() => root.render(<ListedSources sources={sources} />));
    expect(errorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("Encountered two children with the same key"),
    );
    const titles = container.querySelectorAll(".openui-listed-source-item__title");
    expect(titles).toHaveLength(2);
  });

  it("does not warn about duplicate keys when sources have empty string URLs", () => {
    const sources = makeSources(["", ""]);
    act(() => root.render(<ListedSources sources={sources} />));
    expect(errorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("Encountered two children with the same key"),
    );
    const titles = container.querySelectorAll(".openui-listed-source-item__title");
    expect(titles).toHaveLength(2);
  });

  it("keeps entries stable across re-renders with repeated URLs", () => {
    const sources = makeSources([
      "https://example.com/guide",
      "https://example.com/guide",
    ]);
    act(() => root.render(<ListedSources sources={sources} />));
    act(() => root.render(<ListedSources sources={sources} />));
    expect(errorSpy).not.toHaveBeenCalledWith(
      expect.stringContaining("Encountered two children with the same key"),
    );
    const titles = container.querySelectorAll(".openui-listed-source-item__title");
    expect(titles).toHaveLength(2);
    expect(titles[0]?.textContent).toBe("Section 1");
    expect(titles[1]?.textContent).toBe("Section 2");
  });
});
