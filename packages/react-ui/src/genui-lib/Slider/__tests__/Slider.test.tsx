// @vitest-environment jsdom
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openuiLibrary } from "../../openuiLibrary";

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
  vi.useRealTimers();
});

/** Renders a form with one slider holding `value` and returns the action events it emits. */
function render(value: number[], rules: string): ActionEvent[] {
  const program = [
    `root = Form("filters", btns, [priceField])`,
    `priceField = FormControl("Price", Slider("price", "continuous", 0, 100, 1, [0], "Price", ${rules}))`,
    `btns = Buttons([Button("Submit", Action([@ToAssistant("Submit")]), "primary")])`,
  ].join("\n");
  const events: ActionEvent[] = [];
  act(() => {
    root.render(
      <Renderer
        library={openuiLibrary}
        response={program}
        isStreaming={false}
        initialState={{ filters: { price: { value } } }}
        onAction={(e) => events.push(e)}
      />,
    );
  });
  return events;
}

/** Renders a form with one slider holding `value`, clicks "Submit" once and returns the action events. */
async function submit(value: number[], rules: string): Promise<ActionEvent[]> {
  const events = render(value, rules);
  const button = [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === "Submit",
  );
  expect(button).toBeDefined();
  await act(async () => button!.click());
  return events;
}

describe("Slider validation rules", () => {
  it("accepts a value with the numeric rule", async () => {
    const events = await submit([40], "{numeric: true}");
    expect(events).toHaveLength(1);
  });

  it("rejects a range whose upper number breaks the max rule", async () => {
    const events = await submit([20, 80], "{max: 50}");
    expect(events).toHaveLength(0);
    expect(container.textContent).toContain("Must be no more than 50");
  });

  it("accepts a range whose numbers both meet the max rule", async () => {
    const events = await submit([20, 80], "{max: 100}");
    expect(events).toHaveLength(1);
  });

  it("shows the max error when the upper number is typed above the limit", async () => {
    vi.useFakeTimers();
    render([20, 30], "{max: 50}");
    const upper = container.querySelectorAll<HTMLInputElement>('input[type="text"]')[1]!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setValue.call(upper, "80");
      upper.dispatchEvent(new Event("input", { bubbles: true }));
    });
    // SliderBlock debounces the commit by 200 ms
    await act(async () => vi.advanceTimersByTime(250));
    expect(container.textContent).toContain("Must be no more than 50");
  });
});
