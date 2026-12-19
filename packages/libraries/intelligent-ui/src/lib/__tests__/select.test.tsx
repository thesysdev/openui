// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { library } from "../library";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("clears the value when an option with an empty value is chosen", async () => {
  Element.prototype.scrollIntoView ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  const response = `$c = "Paris"\nroot = Col([Select($c, [{value: "", label: "None"}, {value: "Paris", label: "Paris"}], "City"), Text("c=" + $c + ";")])`;
  act(() => root.render(createElement(Renderer, { response, library })));
  const key = (el: Element, k: string) =>
    act(async () => void el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })));
  const trigger = container.querySelector<HTMLElement>('[role="combobox"]')!;
  expect(trigger.textContent).toContain("Paris");
  await key(trigger, "Enter");
  const none = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (o) => o.textContent === "None",
  )!;
  await key(none, "Enter");
  expect(container.textContent).toContain("c=;");
  expect(trigger.textContent).toContain("None");
  act(() => root.unmount());
  container.remove();
});
