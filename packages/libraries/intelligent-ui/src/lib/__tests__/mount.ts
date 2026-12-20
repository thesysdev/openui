import type { ActionEvent } from "@openuidev/react-lang";
import { Renderer } from "@openuidev/react-lang";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { library } from "../library";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<() => void> = [];
afterEach(() => {
  while (mounted.length) mounted.pop()!();
  vi.useRealTimers();
});

export function mount(response: string, initialState?: Record<string, unknown>) {
  const events: ActionEvent[] = [];
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const onAction = (event: ActionEvent) => events.push(event);
  act(() => root.render(createElement(Renderer, { response, library, initialState, onAction })));
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  const button = (name: string) => {
    const found = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === name,
    );
    if (!found) throw new Error(`no button ${name}`);
    return found;
  };
  const inputs = () => [...container.querySelectorAll<HTMLInputElement>("input")];
  return {
    container,
    events,
    inputs,
    sent: () => events.map((e) => [e.humanFriendlyMessage, e.formState]),
    click: async (name: string) => {
      await act(async () => button(name).click());
    },
    type: (input: HTMLInputElement, value: string) =>
      act(() => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        set.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    enter: async (input: HTMLInputElement) => {
      await act(async () => {
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      });
    },
  };
}
