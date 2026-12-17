// @vitest-environment jsdom
import { Renderer } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { library } from "../library";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("lets a nested date picker take focus, select a day and handle Escape before its popover", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const click = async (element: HTMLElement) => {
    await act(async () => {
      element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      element.click();
    });
  };
  const escape = async () => {
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
  };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  try {
    const response = `$d = "2026-03-10"
root = Col([Popover("Pick", Col([DatePicker($d, "When")])), Text("Date: " + $d)])`;
    await act(async () => root.render(<Renderer library={library} response={response} />));
    await click(host.querySelector("button")!);
    const panel = document.querySelector<HTMLElement>('[role="dialog"]')!;
    await click(panel.querySelector<HTMLElement>('[aria-haspopup="dialog"]')!);
    const day = [...document.querySelectorAll<HTMLButtonElement>("table button")].find(
      (button) => button.textContent === "17",
    );
    expect(day).toBeDefined();
    await click(day!);
    expect(host.textContent).toContain("Date: 2026-03-17");
    await escape();
    expect(document.querySelector("table")).toBeNull();
    expect(panel.isConnected).toBe(true);
    await escape();
    expect(panel.isConnected).toBe(false);
  } finally {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  }
});
