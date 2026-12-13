// @vitest-environment jsdom
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WelcomeMascot } from "../components/WelcomeMascot";
import { WelcomeDither } from "../WelcomeDither";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no canvas either; the dither already stops when it gets no context.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each<[string, ReactElement, string]>([
  ["WelcomeMascot", <WelcomeMascot key="mascot" />, "svg"],
  ["WelcomeDither", <WelcomeDither key="dither" />, "canvas"],
])("%s mounts without matchMedia", (_name, element, selector) => {
  expect(window.matchMedia).toBeUndefined();

  act(() => root.render(element));

  expect(container.querySelector(selector)).not.toBeNull();
});
