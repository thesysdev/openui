// @vitest-environment jsdom
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it } from "vitest";
import { openuiLibrary } from "../openuiLibrary";

// https://github.com/thesysdev/openui/issues/1869

beforeEach(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

/**
 * Renders the program, clicks its "Submit" button once and returns the action events. Error
 * messages reported by the Renderer are added to `errors`.
 */
async function submit(program: string, errors: string[] = []): Promise<ActionEvent[]> {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const events: ActionEvent[] = [];
  act(() => {
    root.render(
      <Renderer
        library={openuiLibrary}
        response={program}
        isStreaming={false}
        onAction={(e) => events.push(e)}
        onError={(errs) => errors.push(...errs.map((e) => e.message))}
      />,
    );
  });
  const button = [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === "Submit",
  );
  expect(button).toBeDefined();
  await act(async () => button!.click());
  act(() => root.unmount());
  container.remove();
  return events;
}

const fieldValues = (event: ActionEvent | undefined, formName: string) =>
  Object.fromEntries(
    Object.entries((event?.formState?.[formName] ?? {}) as Record<string, { value: unknown }>).map(
      ([name, field]) => [name, field.value],
    ),
  );

const buttons = `btns = Buttons([Button("Submit", Action([@ToAssistant("Submit")]), "primary")])`;

describe("form inputs submit the defaults they show", () => {
  it("a RadioGroup submits its default", async () => {
    const events = await submit(
      [
        `root = Form("plan", btns, [planField])`,
        `planField = FormControl("Plan", RadioGroup("plan", [r1, r2, r3], "free"))`,
        `r1 = RadioItem("Free", "Basic features", "free")`,
        `r2 = RadioItem("Pro", "Advanced features", "pro")`,
        `r3 = RadioItem("Enterprise", "Full access", "enterprise")`,
        buttons,
      ].join("\n"),
    );
    expect(events).toHaveLength(1);
    expect(fieldValues(events[0], "plan")).toEqual({ plan: "free" });
  });

  it("a Slider, a CheckBoxGroup and a SwitchGroup submit their defaults", async () => {
    const events = await submit(
      [
        `root = Form("prefs", btns, [volumeField, interestsField, settingsField])`,
        `volumeField = FormControl("Volume", Slider("volume", "continuous", 0, 100, 1, [40], "Volume"))`,
        `interestsField = FormControl("Interests", CheckBoxGroup("interests", [c1, c2]))`,
        `c1 = CheckBoxItem("Frontend", "Frontend development", "frontend", true)`,
        `c2 = CheckBoxItem("Backend", "Backend development", "backend")`,
        `settingsField = FormControl("Settings", SwitchGroup("settings", [s1, s2]))`,
        `s1 = SwitchItem("Notifications", "Receive alerts", "notifications", true)`,
        `s2 = SwitchItem("Dark mode", "Use dark theme", "darkMode")`,
        buttons,
      ].join("\n"),
    );
    expect(events).toHaveLength(1);
    expect(fieldValues(events[0], "prefs")).toEqual({
      volume: [40],
      interests: { frontend: true, backend: false },
      settings: { notifications: true, darkMode: false },
    });
  });

  it("a required RadioGroup and a required Slider accept their defaults", async () => {
    const events = await submit(
      [
        `root = Form("plan", btns, [planField, seatsField])`,
        `planField = FormControl("Plan", RadioGroup("plan", [r1, r2], "free", {required: true}))`,
        `r1 = RadioItem("Free", "Basic features", "free")`,
        `r2 = RadioItem("Pro", "Advanced features", "pro")`,
        `seatsField = FormControl("Seats", Slider("seats", "continuous", 1, 50, 1, [5], "Seats", {required: true}))`,
        buttons,
      ].join("\n"),
    );
    expect(events).toHaveLength(1);
    expect(fieldValues(events[0], "plan")).toEqual({ plan: "free", seats: [5] });
  });

  it("a RadioGroup default that matches no item and an empty Slider default send nothing", async () => {
    const events = await submit(
      [
        `root = Form("plan", btns, [planField, seatsField])`,
        `planField = FormControl("Plan", RadioGroup("plan", [r1, r2], "gold"))`,
        `r1 = RadioItem("Free", "Basic features", "free")`,
        `r2 = RadioItem("Pro", "Advanced features", "pro")`,
        `seatsField = FormControl("Seats", Slider("seats", "continuous", 1, 50, 1, [], "Seats"))`,
        buttons,
      ].join("\n"),
    );
    expect(events).toHaveLength(1);
    expect(events[0].formState).toEqual({});
  });

  it("a RadioGroup and a CheckBoxGroup given one item instead of a list render no error", async () => {
    const errors: string[] = [];
    await submit(
      [
        `$single = true`,
        `root = Form("plan", btns, [planField, interestsField])`,
        `planField = FormControl("Plan", RadioGroup("plan", $single ? r1 : [r1], "free"))`,
        `r1 = RadioItem("Free", "Basic features", "free")`,
        `interestsField = FormControl("Interests", CheckBoxGroup("interests", $single ? c1 : [c1]))`,
        `c1 = CheckBoxItem("Frontend", "Frontend development", "frontend", true)`,
        buttons,
      ].join("\n"),
      errors,
    );
    expect(errors).toEqual([]);
  });

  it("a required RadioGroup bound to an empty $variable blocks the submit", async () => {
    const events = await submit(
      [
        `$plan = null`,
        `root = Form("plan", btns, [planField])`,
        `planField = FormControl("Plan", RadioGroup("plan", [r1, r2], "free", {required: true}, $plan))`,
        `r1 = RadioItem("Free", "Basic features", "free")`,
        `r2 = RadioItem("Pro", "Advanced features", "pro")`,
        buttons,
      ].join("\n"),
    );
    expect(events).toHaveLength(0);
  });
});
