// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListedSources } from "../ListedSources";

// https://github.com/thesysdev/openui/issues/2059

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe("ListedSources", () => {
  it.each([["https://example.com/guide"], [""]])(
    "renders sources sharing the url %j without duplicate keys",
    (url) => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      const sources = [
        { title: "Section A", sourceName: "Docs", url },
        { title: "Section B", sourceName: "Docs", url },
      ];
      act(() => root.render(<ListedSources sources={sources} />));

      const titles = [...container.querySelectorAll(".openui-listed-source-item__title")];
      expect(titles.map((el) => el.textContent)).toEqual(["Section A", "Section B"]);
      expect(error.mock.calls.flat().join(" ")).not.toContain("same key");
    },
  );
});
