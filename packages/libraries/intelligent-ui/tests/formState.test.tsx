// @vitest-environment jsdom
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { library } from "../src/lib/library";

afterEach(() => vi.unstubAllGlobals());

async function submit(response: string, ...clicks: string[]) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const events: ActionEvent[] = [];
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        createElement(Renderer, {
          response,
          library,
          onAction: (event) => events.push(event),
        }),
      ),
    );
    for (const label of clicks) {
      const button = [...container.querySelectorAll<HTMLElement>("button, label")].find(
        (el) => el.textContent?.trim() === label,
      );
      if (!button) throw new Error("Missing control " + label);
      await act(async () => button.click());
    }
    expect(events).toHaveLength(1);
    return events[0]!.formState;
  } finally {
    act(() => root.unmount());
  }
}

const checkout = `$wrap = true
$note = "Enjoy the book!"
root = Col([Form("order", [Checkbox($wrap, "Gift wrap"), $wrap ? Input($note, "Note") : null, Button("Review", @ToAssistant("go"))])])`;

it("omits a hidden gift note and restores it when wrapping is enabled again", async () => {
  expect(await submit(checkout, "Gift wrap", "Review")).toEqual({ $wrap: false, order: {} });
  expect(await submit(checkout, "Gift wrap", "Gift wrap", "Review")).toEqual({
    $wrap: true,
    $note: "Enjoy the book!",
    order: {},
  });
});

it("retains a choice made above the form for restoration", async () => {
  const response = `$time = "Morning"
root = Col([Button("Evening", @Set($time, "Evening")), Form("workshop", [Input("Maya", "Name"), Button("Review", @ToAssistant("go"))])])`;
  expect(await submit(response, "Evening", "Review")).toEqual({
    $time: "Evening",
    workshop: { Name: { value: "Maya" } },
  });
});

it("keeps the untouched previous step and current step in one form", async () => {
  const response = `$step = 1
root = Col([Form("trip", [$step == 1 ? Input("Paris", "City") : Input("2", "Guests"), $step == 1 ? Button("Next", @Set($step, 2)) : Button("Review", @ToAssistant("go"))])])`;
  expect(await submit(response, "Next", "Review")).toEqual({
    $step: 2,
    trip: { City: { value: "Paris" }, Guests: { value: "2" } },
  });
});

it("does not submit values from a form replaced in the same position", async () => {
  const response = `$pickup = false
$street = "Rose Lane"
root = Col([Button("Pickup", @Set($pickup, true)), $pickup ? Form("pickup", [Input("Maya", "Name"), Button("Review", @ToAssistant("go"))]) : Form("delivery", [Input($street, "Street")])])`;
  expect(await submit(response, "Pickup", "Review")).toEqual({
    $pickup: true,
    pickup: { Name: { value: "Maya" } },
  });
});

it("keeps a variable written inside a sibling form private", async () => {
  const response = `$badge = ""
root = Col([Form("staff", [Button("Save", @Set($badge, "Staff only"))]), Form("visitor", [Button("Review", @ToAssistant("go"))])])`;
  expect(await submit(response, "Save", "Review")).toEqual({ visitor: {} });
});
