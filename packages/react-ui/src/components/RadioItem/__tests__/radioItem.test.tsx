// @vitest-environment jsdom
import { RadioGroup } from "@radix-ui/react-radio-group";
import { getByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RadioItem } from "../RadioItem";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
let container: HTMLElement | undefined;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
});

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(node));
  return container;
}

describe("RadioItem", () => {
  it("renders a single label with the text in a span and an accessible name", () => {
    const onValueChange = vi.fn();
    const c = mount(
      <RadioGroup onValueChange={onValueChange}>
        <RadioItem value="a" label="Option A" />
      </RadioGroup>,
    );
    expect(c.querySelectorAll("label")).toHaveLength(1);
    const text = c.querySelector(".openui-radio-item-label")!;
    expect(text.tagName).toBe("SPAN");
    expect(getByRole(c, "radio", { name: "Option A" })).toBeTruthy();
    act(() => (text as HTMLElement).click());
    expect(onValueChange).toHaveBeenCalledWith("a");
  });
});
