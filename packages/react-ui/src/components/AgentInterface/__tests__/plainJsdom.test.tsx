// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { makeMockLLM, makeMockStorage, mockSSEResponse } from "../../../__test-helpers/mockChat";
import { AgentInterface } from "../AgentInterface";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

it("mounts, sends a message and shows the reply in plain jsdom", async () => {
  expect(window.matchMedia).toBeUndefined();
  expect(typeof ResizeObserver).toBe("undefined");
  expect(HTMLElement.prototype.scrollTo).toBeUndefined();

  const llm = makeMockLLM({ send: () => mockSSEResponse("Hello from the assistant.", 10) });
  await act(async () => root.render(<AgentInterface llm={llm} storage={makeMockStorage()} />));
  await wait(20);

  const input = container.querySelector("textarea");
  expect(input).not.toBeNull();

  await act(async () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setValue.call(input, "hi there");
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {
    input!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
  await wait(100);

  expect(container.textContent).toContain("hi there");
  expect(container.textContent).toContain("Hello from the assistant.");
});
