// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { library } from "../library";
import { mount as mountRenderer } from "./mount";

function mount(response: string, initialState?: Record<string, unknown>) {
  const ui = mountRenderer(response, initialState);
  const { container, events, inputs } = ui;
  return {
    container,
    payload: () => events.at(-1)?.formState,
    values: () => inputs().map((input) => input.value),
    type: (index: number, value: string) => ui.type(inputs()[index]!, value),
    click: ui.click,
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
    ["/[/i", "bad", false],
    ["/^[A-Z]{3}$/", "abc", false],
    ["/^[A-Z]{3}$/i", "ab1", false],
    ["^[a-z]{3}$", "abc", true],
    ["[", "bad", false],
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

it("accepts a form name before its children", async () => {
  const ui = mount(`root = Form("contact",[Input("", "Name"), ${send}])`);
  ui.type(0, "Ann");
  await ui.click("Send");
  expect(ui.sent("contact")).toEqual({ Name: "Ann" });
});

it("runs the mode action with the selected value and names the group", async () => {
  const ui = mount(`$mode = "Focus"
$seconds = 1500
root = Col([SegmentedControl($mode, ["Focus", "Break"], false, @Set($seconds, $mode == "Break" ? 300 : 1500), "Timer mode"), Timer($seconds)])`);
  expect(ui.container.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe(
    "Timer mode",
  );
  await ui.click("Break");
  expect(ui.container.textContent).not.toContain("25:00Start");
  expect(ui.container.textContent).toContain("5:00Start");
  await ui.click("Focus");
  expect(ui.container.textContent).toContain("25:00Start");
});

it("names a segmented group from its options by default", () => {
  const ui = mount('root = Col([SegmentedControl("A", ["A","B"])])');
  expect(ui.container.querySelector('[role="radiogroup"]')?.getAttribute("aria-label")).toBe(
    "A, B",
  );
});

it("accepts explicit decimal and percent rates, including low rates", () => {
  const ui = mount(
    `root = Col([Text("decimal=" + @Payment(400000,0.065/12,360,"decimal")), Text("percent=" + @Payment(400000,6.5/12,360,"percent")),Text("low=" + @Payment(400000,0.065/12,360,"percent"))])`,
  );
  for (const value of ["decimal=2528.27", "percent=2528.27", "low=1122.00"])
    expect(ui.container.textContent).toContain(value);
});

it("keeps the current item when a named Each template updates a checklist", async () => {
  const ui = mount(`$items=[{id:1,name:"Tent",done:false},{id:2,name:"Stove",done:false}]
root=Col([Col(@Each($items,"item",row)),Text("done="+@Count(@Filter($items,"done","==",true)))])
row=Button(item.name,@Set($items,@Update($items,"id",item.id,"done",!item.done)))`);
  await ui.click("Stove");
  expect(ui.container.textContent).toContain("done=1");
  await ui.click("Tent");
  expect(ui.container.textContent).toContain("done=2");
});

it("reads a payment rate with no unit as a percent and rejects nonnumeric selections", () => {
  const payment = library.functions.Payment.fn;
  expect(payment({ principal: 10000, rate: 0.1 / 12, periods: 12 })).toBeCloseTo(833.78, 2);
  expect(payment({ principal: 1000, rate: 0.005, periods: 12 })).toBeCloseTo(83.36, 2);
  expect(payment({ principal: 120, rate: 0, periods: 12 })).toBe(10);
  const ui = mount('root = Text("pay=" + @Payment(400000,6.5 / 12,"360 months"))');
  expect(ui.container.textContent).toBe("pay=");
});

it("reads a currency written as a phrase, such as Japanese yen", () => {
  const format = (currency: string) =>
    library.functions.Format.fn({ value: 1250, kind: "currency", currency });
  expect(format("Japanese yen")).toBe("¥1,250");
  expect(format("South Korean won")).toBe("₩1,250");
  expect(format("euros")).toBe("€1,250.00");
  expect(format("JPY")).toBe("¥1,250");
});

it("reads whole a $variable declared as an object with only a value key", async () => {
  const response = `$only = {value: 5}
root = Col([Text("got=" + $only.value), Button("Set", @Set($only, {value: 7}))])`;
  const view = mount(response);
  expect(view.container.textContent).toContain("got=5");
  await view.click("Set");
  expect(view.container.textContent).toContain("got=7");
  const restored = mount(response, { $only: { value: 9 } });
  expect(restored.container.textContent).toContain("got=9");
});
