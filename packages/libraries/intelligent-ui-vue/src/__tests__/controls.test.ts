/** What differs from React on purpose in the controls, or cannot be compared with it. */
import { afterEach, describe, expect, it } from "vitest";
import { act, type Step } from "./harness/page";
import { closeAll, draw, settle, start } from "./harness/vue";

const NOON = Date.UTC(2026, 9, 9, 12);
const clock = start(NOON);
const zone = process.env["TZ"];
afterEach(() => {
  closeAll();
  process.env["TZ"] = zone;
});

async function open(source: string) {
  clock.set(NOON);
  const view = draw(source);
  await settle();
  return {
    ...view,
    async step(step: Step) {
      await act(view.host, step, clock);
      await settle();
    },
    find: (selector: string) => document.querySelector<HTMLElement>(selector),
    all: (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)],
  };
}

describe("names for a screen reader", () => {
  it("a date field has its label and its date", async () => {
    const view = await open('root = Col([DatePicker("2026-03-09", "Arrival"), DatePicker()])');
    const [arrival, bare] = view.all("[aria-haspopup=dialog]");
    expect(arrival.getAttribute("aria-label")).toBe("Arrival, Mar 9, 2026");
    expect(bare.getAttribute("aria-label")).toBeNull();
    expect(bare.textContent).toBe("Select a date");
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(view.find("[role=dialog]")!.getAttribute("aria-label")).toBe("Arrival");
    const days = view.all("[role=grid] button");
    expect(days[8].getAttribute("aria-label")).toBe("Monday, March 9, 2026, selected");
    expect(days[0].getAttribute("aria-label")).toBe("Sunday, March 1, 2026");
    expect(view.warnings).toEqual([]);
  });

  it("today says so", async () => {
    const view = await open("root = DatePicker()");
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(document.activeElement!.getAttribute("aria-label")).toBe(
      "Today, Friday, October 9, 2026",
    );
  });

  it("labels belong to their controls", async () => {
    const view = await open(
      'root = Col([Select("a", ["a"], "Letter"), Checkbox(true, "Agree"), RadioGroup("x", ["x", "y"], "Pick")])',
    );
    const select = view.find("[role=combobox]") as HTMLButtonElement;
    expect([...select.labels].map((label) => label.firstChild!.textContent)).toEqual(["Letter"]);
    const checkbox = view.find("[role=checkbox]") as HTMLButtonElement;
    expect(new Set([...checkbox.labels].map((label) => label.textContent))).toEqual(
      new Set(["Agree"]),
    );
    const radios = view.all("[role=radio]") as HTMLButtonElement[];
    expect(radios.map((radio) => radio.labels[0].textContent)).toEqual(["x", "y"]);
    expect(view.find("fieldset > legend")!.textContent).toBe("Pick");
  });

  it("a label that is still streaming in names its control in the end", async () => {
    const view = await open('root = Col([Checkbox($a, "Ag")])');
    view.stream('root = Col([Checkbox($a, "Agree")])', false);
    await settle();
    const checkbox = view.find("[role=checkbox]") as HTMLButtonElement;
    expect(checkbox.getAttribute("aria-label")).toBeNull();
    expect(checkbox.labels[0].textContent).toBe("Agree");
  });
});

it("draws bold text and links in RadioGroup cards, and no HTML", async () => {
  const view = await open(
    'root = RadioGroup("a", [{value: "a", label: "**Big** one", description: "See [this](https://example.com) <b>x</b>"}], "Pick", "cards")',
  );
  const title = view.find(".openui-option-cards-title")!;
  expect(title.textContent).toBe("Big one");
  expect(title.querySelector("strong")!.textContent).toBe("Big");
  const subtitle = view.find(".openui-option-cards-subtitle")!;
  expect(subtitle.textContent).toBe("See this <b>x</b>");
  expect(subtitle.querySelector("b")).toBeNull();
});

describe("dates", () => {
  const program =
    'root = Col([DatePicker($day, "Day", "2026-03-05", "2026-03-20"), Text("Day: " + $day)])\n$day = "2026-03-09"';

  // East and west of UTC, at the ends of the day, and with a clock change on the day picked.
  it.each([
    "UTC",
    "America/New_York",
    "Asia/Kolkata",
    "Pacific/Kiritimati",
    "Pacific/Pago_Pago",
    "Australia/Lord_Howe",
  ])("are the day that was picked in %s", async (name) => {
    process.env["TZ"] = name;
    const view = await open(program);
    expect(view.find("[aria-haspopup=dialog]")!.textContent).toBe("Mar 9, 2026");
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(document.activeElement!.textContent).toBe("9");
    await view.step({ on: "[role=grid] button", in: "page", at: 7, click: true });
    expect(view.host.textContent).toContain("Day: 2026-03-08");
    expect(view.find("[aria-haspopup=dialog]")!.textContent).toBe("Mar 8, 2026");
    expect(view.find("[role=grid] [data-selection=single]")!.textContent).toBe("8");
  });

  it("a refused day is not shown as chosen, and the reason is", async () => {
    const view = await open(
      'root = Col([DatePicker(null, "Day", "2026-10-05", "2026-10-20"), Text("After")])',
    );
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    await view.step({ on: "[role=grid] button", in: "page", at: 1, click: true });
    expect(view.find("[role=alert]")!.textContent).toBe("Choose Oct 5, 2026 or later");
    expect(view.find("[aria-haspopup=dialog]")!.textContent).toBe("Select a date");
    expect(view.find("[data-selection]")).toBeNull();
    expect(view.events).toEqual([]);
    await view.step({ on: "[role=grid] button", in: "page", at: 6, click: true });
    expect(view.find("[role=alert]")).toBeNull();
    expect(view.find("[aria-haspopup=dialog]")!.textContent).toBe("Oct 7, 2026");
  });

  it("keeps to the years its menu has", async () => {
    const view = await open(
      'root = Col([DatePicker("1850-05-05"), DatePicker("0099-01-01", null, "0100-01-01")])',
    );
    expect(view.all("[aria-haspopup=dialog]").map((field) => field.textContent)).toEqual([
      "May 5, 1850",
      "Jan 1, 0099",
    ]);
    // As React writes it here and there.
    expect(view.find("[role=alert]")!.textContent).toBe("Choose Jan 1, 100 or later");
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(view.find("[role=grid]")!.getAttribute("aria-label")).toBe("January 1900");
    expect(view.warnings).toEqual([]);
  });

  it("has a calendar named after its field", async () => {
    const view = await open(
      'root = Col([DatePicker("2026-06-12", "Check-in"), DatePicker("2026-06-15")])',
    );
    for (const [at, name] of [
      [0, "Check-in"],
      [1, "Choose a date"],
    ] as const) {
      await view.step({ on: "[aria-haspopup=dialog]", at, click: true });
      const panel = view.find("[role=dialog]")!;
      expect(panel.getAttribute("aria-label")).toBe(name);
      expect(panel.querySelector("[role=group]")!.getAttribute("aria-label")).toBe(
        `${name}, June 2026`,
      );
      expect(panel.textContent).not.toContain("Event Date");
      await view.step({ on: ":focus", in: "page", key: "Escape" });
    }
  });

  it("the page behind is pressed: the calendar closes", async () => {
    const view = await open(program);
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(view.find("[role=grid]")).not.toBeNull();
    await view.step({ on: ".openui-intelligent-text", press: true });
    expect(view.find("[role=grid]")).toBeNull();
  });
});

it("a Select has the focus again after a press elsewhere closes its menu", async () => {
  const view = await open(
    'root = Col([Select($size, ["S", "M"], "Size"), Text("Elsewhere")])\n$size = "S"',
  );
  const field = view.find("[role=combobox]")!;
  await view.step({ on: "[role=combobox]", key: "Enter" });
  expect(view.find("[role=listbox]")).not.toBeNull();
  document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  for (let i = 0; i < 5; i++) await Promise.resolve();
  // A browser takes the focus away as part of the press.
  (document.activeElement as HTMLElement).blur();
  await settle();
  expect(view.find("[role=listbox]")).toBeNull();
  expect(document.activeElement).toBe(field);
  expect(view.warnings).toEqual([]);
});

describe("a Select in a Popover", () => {
  it("opens inside the panel, and Escape closes one at a time", async () => {
    const view = await open(
      'root = Col([Popover("More", [Select($size, ["S", "M"], "Size")]), Text("Size: " + $size)])\n$size = "S"',
    );
    await view.step({ on: "button", click: true });
    // Nothing next to the field: the panel would leave space for it.
    expect(view.find("[role=dialog]")!.children).toHaveLength(1);
    await view.step({ on: "[role=combobox]", in: "panel", key: "Enter" });
    expect(view.find("[role=dialog] [role=listbox]")).not.toBeNull();
    await view.step({ on: ":focus", in: "page", key: "Escape" });
    expect(view.find("[role=listbox]")).toBeNull();
    expect(document.activeElement).toBe(view.find("[role=dialog] [role=combobox]"));
    await view.step({ on: "[role=combobox]", in: "panel", key: "Enter" });
    await view.step({ on: "[role=option]", in: "page", at: 1, click: true });
    expect(view.host.textContent).toContain("Size: M");
    await view.step({ on: ":focus", in: "page", key: "Escape" });
    expect(view.find("[role=dialog]")).toBeNull();
    expect(view.warnings).toEqual([]);
  });
});

/** The first field of a kind, by what it is drawn as. */
const FIELD = "[role=combobox]";

describe("a program that changes what is on the page", () => {
  const next = (to: number) => `Button("To ${to}", Action([@Set($step, ${to})]))`;

  it("a form that comes back has what was typed, under the same names", async () => {
    const send = 'Button("Send", Action([@ToAssistant("go")]))';
    const view = await open(
      `root = Col([$step == 1 ? Form("who", [Input("", "Full name"), ${next(2)}, ${send}]) : Form("where", [Select("", ["Oslo"], "City"), ${next(1)}])])\n$step = 1`,
    );
    await view.step({ on: "input", input: "Ann" });
    await view.step({ on: "button", click: true });
    expect(view.find("input")).toBeNull();
    await view.step({ on: `button:not(${FIELD})`, click: true });
    expect(view.find("input")).toHaveProperty("value", "Ann");
    await view.step({ on: "input", input: "Bob" });
    await view.step({ on: "button", at: 1, click: true });
    const sent = view.events.find((event) => JSON.stringify(event).includes('"go"'));
    expect(JSON.stringify(sent)).toContain("Bob");
    expect(JSON.stringify(sent)).not.toMatch(/Ann|Full name 2/);
    expect(view.warnings).toEqual([]);
  });

  it("fields of one name keep their values when another comes before them", async () => {
    const form = (first: string) =>
      `root = Form("trip", [Input("", "Reason"), ${first}TextArea("", "Notes"), Input("", "Notes"), Input("", "Phone")])`;
    const view = await open(form(""));
    await view.step({ on: "textarea", input: "first" });
    await view.step({ on: "input", at: 1, input: "second" });
    view.stream(form('TextArea("", "New"), '), false);
    await settle();
    const values = view.all("input, textarea").map((field) => (field as HTMLInputElement).value);
    expect(values).toEqual(["", "", "first", "second", ""]);
  });

  it("a calendar stays open when its field gets an error or a label", async () => {
    const field = (label: string) => `root = DatePicker("2026-06-15", ${label}, "2026-06-10")`;
    const view = await open(field("null"));
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    await view.step({ on: "[role=grid] button", in: "page", click: true });
    expect(view.find("[role=alert]")!.textContent).toBe("Choose Jun 10, 2026 or later");
    expect(view.all("[role=grid]")).toHaveLength(1);
    await view.step({ on: "[role=grid] button", in: "page", at: 19, click: true });
    expect(view.find("[aria-haspopup=dialog]")!.textContent).toBe("Jun 20, 2026");
    expect(view.all("[role=grid]")).toHaveLength(1);
    view.stream(field('"Arrival"'), false);
    await settle();
    expect(view.all("[role=grid]")).toHaveLength(1);
    await view.step({ on: ":focus", in: "page", key: "Escape" });
    expect(view.find("[role=grid]")).toBeNull();
    expect(document.activeElement).toBe(view.find("[aria-haspopup=dialog]"));
    expect(view.warnings).toEqual([]);
  });

  it("a menu goes on with the keyboard when the option with the focus is gone", async () => {
    const field = (options: string) => `root = Select("A", ${options}, "Letter")`;
    const view = await open(field('["A", "B", "C"]'));
    await view.step({ on: FIELD, key: "Enter" });
    view.all("[role=option]")[1].focus();
    view.stream(field('["A", "X", "Y"]'), false);
    await settle();
    expect(document.activeElement).toBe(view.find("[role=listbox]"));
  });
});

it("a click no press came before opens a Select, as one on its label does", async () => {
  const view = await open('root = Select("A", ["A", "B"], "Letter")');
  const field = view.find(FIELD)!;
  field.click();
  await settle();
  expect(view.all("[role=option]")).toHaveLength(2);
  await view.step({ on: ":focus", in: "page", key: "Escape" });
  expect(view.find("[role=option]")).toBeNull();
  // Once a mouse has used the field, a click on the label only gives it the focus.
  const press = Object.assign(new MouseEvent("pointerdown", { button: 2 }), {
    pointerType: "mouse",
  });
  field.hasPointerCapture = () => false;
  field.dispatchEvent(press);
  field.click();
  field.click();
  await settle();
  expect(view.find("[role=option]")).toBeNull();
});

it("choosing what is chosen already changes nothing", async () => {
  const view = await open(
    'root = Col([Select("A", ["A", "B"], "One"), RadioGroup("", ["", "B"], "Two")])',
  );
  await view.step({ on: FIELD, key: "Enter" });
  await view.step({ on: "[role=option]", in: "page", click: true });
  expect(view.find("[role=option]")).toBeNull();
  await view.step({ on: "[role=radio]", click: true });
  expect(view.events).toEqual([]);
  await view.step({ on: "[role=radio]", at: 1, click: true });
  expect(view.events).not.toEqual([]);
});

it("a field that is taken off the page was not left by the user", async () => {
  const view = await open(
    'root = Form("f", [Input("", null, "text", "Name", {minLength: 3}), TextArea("", null, "Notes", 3, {minLength: 3}), Button("Send", Action([@ToAssistant("go")]))])',
  );
  // What browsers do, and jsdom does not.
  const remove = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    const focused = document.activeElement;
    if (focused !== document.body && child.contains(focused))
      focused!.dispatchEvent(new FocusEvent("blur"));
    return remove.call(this, child) as T;
  };
  try {
    for (const field of ["input", "textarea"]) {
      await view.step({ on: field, input: "a" });
      await view.step({ on: "button", click: true });
      expect(view.find("[role=alert]"), field).not.toBeNull();
      view.find(field)!.focus();
      await view.step({ on: field, input: "ab" });
      expect(view.find(`label > ${field}`), field).toBeNull();
      await view.step({ on: field, input: "abc" });
    }
  } finally {
    Node.prototype.removeChild = remove;
  }
});
