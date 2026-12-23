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
    const view = await open('root = Col([DatePicker("1850-05-05"), DatePicker("0099-01-01")])');
    expect(view.all("[aria-haspopup=dialog]").map((field) => field.textContent)).toEqual([
      "May 5, 1850",
      "Jan 1, 99",
    ]);
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(view.find("[role=grid]")!.getAttribute("aria-label")).toBe("January 1900");
    expect(view.warnings).toEqual([]);
  });

  it("the page behind is pressed: the calendar closes", async () => {
    const view = await open(program);
    await view.step({ on: "[aria-haspopup=dialog]", click: true });
    expect(view.find("[role=grid]")).not.toBeNull();
    await view.step({ on: ".openui-intelligent-text", press: true });
    expect(view.find("[role=grid]")).toBeNull();
  });
});

describe("a Select in a Popover", () => {
  it("opens inside the panel, and Escape closes one at a time", async () => {
    const view = await open(
      'root = Col([Popover("More", [Select($size, ["S", "M"], "Size")]), Text("Size: " + $size)])\n$size = "S"',
    );
    await view.step({ on: "button", click: true });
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
