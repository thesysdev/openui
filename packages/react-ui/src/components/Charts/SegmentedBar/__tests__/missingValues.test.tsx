// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SegmentedBar } from "../SegmentedBar";

beforeAll(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no canvas; the legend measures label widths with one.
  (HTMLCanvasElement.prototype as any).getContext = () => ({
    font: "",
    measureText: (t: string) => ({ width: String(t).length * 7 }),
  });
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as any;
  (globalThis as any).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const data = [
  { k: "Desktop", v: 420 },
  { k: "Mobile", v: null },
  { k: "Tablet", v: 250 },
  { k: "TV", v: 0 },
] as any;

describe("SegmentedBar with a missing value", () => {
  it("draws no segment for the missing item (a real 0 keeps its segment)", () => {
    act(() =>
      root.render(<SegmentedBar data={data} categoryKey="k" dataKey="v" legendVariant="default" />),
    );
    const segments = [...container.querySelectorAll("[data-index]")].map((s) =>
      s.getAttribute("data-index"),
    );
    expect(segments).toEqual(["0", "2", "3"]);
  });

  it("the legend says No data for the missing item", () => {
    act(() =>
      root.render(<SegmentedBar data={data} categoryKey="k" dataKey="v" legendVariant="default" />),
    );
    expect(container.textContent).toContain("MobileNo data");
  });
});
