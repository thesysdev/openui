// @vitest-environment jsdom
import type { ActionEvent } from "@openuidev/react-lang";
import { Renderer } from "@openuidev/react-lang";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { library } from "../library";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<() => void> = [];
afterEach(() => {
  while (mounted.length) mounted.pop()!();
});

function mount(response: string, initialState?: Record<string, unknown>) {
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
  const inputs = () => [...container.querySelectorAll<HTMLInputElement>("input")];
  return {
    container,
    values: () => inputs().map((input) => input.value),
    type: (index: number, value: string) =>
      act(() => {
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        set.call(inputs()[index], value);
        inputs()[index]!.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    click: (name: string) =>
      act(async () => {
        [...container.querySelectorAll("button")]
          .find((button) => button.textContent?.trim() === name)!
          .click();
      }),
    sent: (name = "root") => {
      const form = events.at(-1)?.formState?.[name] as Record<string, { value: unknown }>;
      return form && Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.value]));
    },
  };
}

const send = 'Button("Send", @ToAssistant("go"))';

describe("field keys", () => {
  it.each([
    [["Name", "Name", "Name 2"], { Name: "A", "Name 3": "B", "Name 2": "C" }],
    [["Name 2", "Name", "Name"], { "Name 2": "A", Name: "B", "Name 3": "C" }],
    [["Name", "Name", "Name"], { Name: "A", "Name 2": "B", "Name 3": "C" }],
  ])("gives each of %j its own value", async (labels, sent) => {
    const fields = labels.map((label) => `Input("", "${label}")`).join(", ");
    const ui = mount(`root = Form([${fields}, ${send}])`);
    ["A", "B", "C"].forEach((value, i) => ui.type(i, value));
    await ui.click("Send");
    expect(ui.values()).toEqual(["A", "B", "C"]);
    expect(ui.sent()).toEqual(sent);
  });

  it("keeps a label apart from a statement of the same name", async () => {
    const ui = mount(`city = Input("", "Town")\nroot = Form([Input("", "city"), city, ${send}])`);
    ui.type(0, "A");
    ui.type(1, "B");
    await ui.click("Send");
    expect(ui.sent()).toEqual({ "city 2": "A", city: "B" });
  });
});

describe("one form per step", () => {
  const program = [
    "$step = 1",
    'one = Button("Next", @Set($step, 2))',
    'two = Button("Back", @Set($step, 1))',
    `root = Col([$step == 1 ? Form([Input("", "Your name"), one]) : null, $step == 2 ? Form([Input("", "Email"), two, ${send}]) : null])`,
  ].join("\n");

  it("keeps repeated passenger labels separate across navigation and reload", async () => {
    const passengers = program.replace("Your name", "Name").replace("Email", "Name");
    const ui = mount(passengers);
    ui.type(0, "Ann");
    await ui.click("Next");
    expect(ui.values()).toEqual([""]);
    ui.type(0, "Bo");
    await ui.click("Send");
    expect(ui.sent("Form")).toEqual({ Name: "Ann", "Name 2": "Bo", $step: 2 });
    await ui.click("Back");
    expect(ui.values()).toEqual(["Ann"]);
    await ui.click("Next");
    expect(ui.values()).toEqual(["Bo"]);
    const reopened = mount(passengers, {
      $step: 2,
      Form: { Name: { value: "Ann" }, "Name 2": { value: "Bo" } },
    });
    expect(reopened.values()).toEqual(["Bo"]);
    await reopened.click("Back");
    expect(reopened.values()).toEqual(["Ann"]);
  });

  it("does not transfer the running state when timers switch in place", async () => {
    const ui = mount(
      '$step = 1\nroot = Card([$step == 1 ? Timer(60) : Timer(300),one,two])\none = Button("Next", @Set($step, 2))\ntwo = Button("Back", @Set($step, 1))',
    );
    await ui.click("Start");
    expect(ui.container.textContent).toContain("Pause");
    await ui.click("Next");
    expect(ui.container.textContent).toContain("5:00Start");
    await ui.click("Back");
    expect(ui.container.textContent).toContain("Pause");
  });

  it("starts a separate countdown on the second step", () => {
    const ui = mount(
      "$step = 1\nroot = Card([$step == 1 ? Card([Timer(60)]) : null, $step == 2 ? Col([Timer(300)]) : null])",
      { $step: 2, Timer: { value: 58 } },
    );
    expect(ui.container.textContent).toContain("5:00");
  });

  it("sends both answers, and Back shows the first", async () => {
    const ui = mount(program);
    ui.type(0, "Ann");
    await ui.click("Next");
    expect(ui.values()).toEqual([""]);
    ui.type(0, "a@b.co");
    await ui.click("Send");
    expect(ui.sent("Form")).toMatchObject({ "Your name": "Ann", Email: "a@b.co" });
    await ui.click("Back");
    expect(ui.values()).toEqual(["Ann"]);
  });

  it("reopens with both answers", async () => {
    const saved = { $step: 2, Form: { "Your name": { value: "Ann" }, Email: { value: "a@b.co" } } };
    const ui = mount(program, saved);
    expect(ui.values()).toEqual(["a@b.co"]);
    await ui.click("Send");
    expect(ui.sent("Form")).toMatchObject({ "Your name": "Ann", Email: "a@b.co" });
    await ui.click("Back");
    expect(ui.values()).toEqual(["Ann"]);
  });
});

describe("pattern rules", () => {
  it.each([
    ["/^[A-Z]{3}$/i", "abc", true],
    ["/^[A-Z]{3}$/", "abc", false],
    ["/^[A-Z]{3}$/i", "ab1", false],
    ["^[a-z]{3}$", "abc", true],
  ])("%s on %s", async (pattern, text, passes) => {
    const ui = mount(
      `root = Form([Input("", "Code", "text", null, {pattern: "${pattern}"}), ${send}])`,
    );
    ui.type(0, text);
    await ui.click("Send");
    expect(ui.sent()).toEqual(passes ? { Code: text } : undefined);
  });
});

it("announces each Markdown heading level", () => {
  const ui = mount(`root = Col([Markdown("#### four\\n\\n##### five\\n\\n###### six")])`);
  const levels = [...ui.container.querySelectorAll('[role="heading"]')].map((h) =>
    h.getAttribute("aria-level"),
  );
  expect(levels).toEqual(["5", "6", "7"]);
});
