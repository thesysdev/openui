// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Carousel, CarouselContent, CarouselNext, CarouselPrevious } from "../Carousel";

let container: HTMLDivElement;
let root: Root;

const originalResizeObserver = globalThis.ResizeObserver;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;

  // Make the content scrollable both ways so the prev/next buttons render.
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    value: 200,
  });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    value: 1000,
  });
  Object.defineProperty(HTMLElement.prototype, "scrollLeft", {
    configurable: true,
    writable: true,
    value: 100,
  });

  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  globalThis.ResizeObserver = originalResizeObserver;
});

const renderCarousel = (labels: { previous?: string; next?: string } = {}) => {
  const previousProps = labels.previous ? { "aria-label": labels.previous } : {};
  const nextProps = labels.next ? { "aria-label": labels.next } : {};
  act(() =>
    root.render(
      <Carousel>
        <CarouselContent>
          <div>One</div>
          <div>Two</div>
        </CarouselContent>
        <CarouselPrevious icon={<span aria-hidden="true">‹</span>} {...previousProps} />
        <CarouselNext icon={<span aria-hidden="true">›</span>} {...nextProps} />
      </Carousel>,
    ),
  );
};

const buttons = () => Array.from(container.querySelectorAll("button"));

describe("CarouselPrevious and CarouselNext accessible names", () => {
  it("give the icon-only buttons default accessible names", () => {
    renderCarousel({});
    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Previous slide",
      "Next slide",
    ]);
  });

  it("lets callers override the accessible names", () => {
    renderCarousel({ previous: "Back", next: "Forward" });
    expect(buttons().map((button) => button.getAttribute("aria-label"))).toEqual([
      "Back",
      "Forward",
    ]);
  });
});
