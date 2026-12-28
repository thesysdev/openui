// @vitest-environment jsdom
import { getByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckBoxItem } from "../CheckBoxItem";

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

describe("CheckBoxItem", () => {
  it("renders a single label with the text in a span and an accessible name", () => {
    const onChange = vi.fn();
    const c = mount(<CheckBoxItem label="Accept" onChange={onChange} />);
    expect(c.querySelectorAll("label")).toHaveLength(1);
    const text = c.querySelector(".openui-checkbox-item-label")!;
    expect(text.tagName).toBe("SPAN");
    expect(getByRole(c, "checkbox", { name: "Accept" })).toBeTruthy();
    act(() => (text as HTMLElement).click());
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
