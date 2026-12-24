/** What the page, the network and the app around an answer do, which React's recording has not. */
import { Renderer } from "@openuidev/vue-lang";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { defineComponent, h, KeepAlive, shallowRef } from "vue";
import { loadIcon } from "../common/react-components/icons";
import { library } from "../index";
import { act, readPage, type Step } from "./harness/page";
import { reference } from "./harness/reference";
import { closeAll, draw, mount, preload, settle, start } from "./harness/vue";

start(reference("programs").header.clock);
beforeAll(() => preload([]), 60_000);
afterEach(closeAll);

async function open(source: string) {
  const view = draw(source);
  await settle();
  return view;
}

describe("a photo that answers after another took its place", () => {
  async function replaced() {
    const { host } = await open(
      'root = Col([Button("Next", Action([@Set($at, "https://x.test/2.png")])), Image($at, "A photo")])\n$at = "https://x.test/1.png"',
    );
    const photo = () => host.querySelector("img");
    const answer = async (image: Element, type: "load" | "error") => {
      image.dispatchEvent(new Event(type));
      await settle();
    };
    const before = photo()!;
    await act(host, { on: "button", click: true });
    await settle();
    expect(photo()!.src).toBe("https://x.test/2.png");
    return { before, photo, answer, state: () => photo()?.parentElement!.dataset["state"] };
  }

  it.each(["load", "error"] as const)("does not hide the new one with its %s", async (type) => {
    const { before, photo, answer, state } = await replaced();
    await answer(before, type);
    expect(state()).toBeUndefined();
    await answer(photo()!, "load");
    expect(state()).toBe("loaded");
    await answer(before, type);
    expect(state()).toBe("loaded");
  });

  it("does not ask again for a new one that failed", async () => {
    const { before, photo, answer } = await replaced();
    await answer(photo()!, "error");
    expect(photo()).toBeNull();
    await answer(before, "error");
    expect(photo()).toBeNull();
  });
});

describe("a value a program has no use for", () => {
  it("an empty text is not yes", async () => {
    const program = (value: string) =>
      `root = Col([Text("One", null, null, null, $value, $value, $value), Checkbox($done, "Two", $value), SegmentedControl("a", ["a", "b"], $value)])\n$done = true\n$value = ${value}`;
    const shown = async (value: string) => {
      const view = await open(program(value));
      const page = readPage(view.host);
      view.close();
      return page;
    };
    const no = await shown("false");
    expect(await shown('""')).toBe(no);
    expect(await shown("true")).not.toBe(no);
  });

  it("the name of something every object has is no size", async () => {
    await loadIcon("star");
    const { host, warnings } = await open(
      'root = Col([Title("Hi", $size), Icon("star", $size)])\n$size = "constructor"',
    );
    expect(host.querySelector("[role=heading]")!.getAttribute("aria-level")).toBe("3");
    expect(host.querySelector("svg")!.getAttribute("width")).toBe("18");
    expect(warnings).toEqual([]);
  });
});

describe("an answer in <KeepAlive>", () => {
  // Drawn at the end of the page, so nothing takes them away with the answer.
  const outside: Record<string, { source: string; steps: Step[] }> = {
    Popover: {
      source: 'root = Popover("More", "Inside")',
      steps: [{ on: "button", click: true }],
    },
    Select: {
      source: 'root = Select("A", ["A", "B"], "Letter")',
      steps: [{ on: "[role=combobox]", key: "Enter" }],
    },
    DatePicker: {
      source: 'root = DatePicker("2026-06-12", "Day")',
      steps: [{ on: "[aria-haspopup=dialog]", click: true }],
    },
    Celebration: {
      source:
        'root = Col([Button("Go", Action([@Set($won, true)])), Celebration($won)])\n$won = false',
      steps: [{ on: "button", click: true }],
    },
    Chart: {
      source: 'root = Chart("pie", [{name: "A", n: 1}, {name: "B", n: 2}], "name", ["n"])',
      steps: [{ on: "svg path", move: [5, 5] }],
    },
  };

  it.each(Object.entries(outside))("takes its open %s with it", async (_, { source, steps }) => {
    const away = shallowRef(false);
    const Answer = defineComponent({
      render: () => h(Renderer, { response: source, library, isStreaming: false }),
    });
    const Other = defineComponent({ render: () => h("p", "Another page") });
    const { host } = mount(() => h(KeepAlive, () => h(away.value ? Other : Answer)));
    await settle();
    const drawn = () => [...document.body.children].filter((el) => !el.contains(host)).length;
    const before = drawn();
    document.dispatchEvent(new Event("pointerdown"));
    for (const step of steps) await act(host, step);
    await settle();
    expect(drawn()).toBeGreaterThan(before);
    away.value = true;
    await settle();
    expect(host.textContent).toBe("Another page");
    expect(drawn()).toBe(before);
    away.value = false;
    await settle();
    expect(host.textContent).not.toBe("Another page");
    expect(drawn()).toBe(before);
  });
});

it("the arrow left at the end of a carousel comes after the one that had the focus", async () => {
  const { host } = await open('root = Carousel(["One", "Two", "Three"])');
  const track = host.querySelector<HTMLElement>("[data-mask]")!;
  const layout = { offsetWidth: 100, scrollWidth: 300, scrollLeft: 0 };
  for (const name of Object.keys(layout) as (keyof typeof layout)[])
    Object.defineProperty(track, name, { get: () => layout[name] });
  const arrows = () =>
    [...host.querySelectorAll("button")].map((button) => button.getAttribute("aria-label"));
  const scroll = async (to: number) => {
    layout.scrollLeft = to;
    track.dispatchEvent(new Event("scroll"));
    await settle();
  };
  await scroll(0);
  expect(arrows()).toEqual(["Next"]);
  const removed: number[] = [];
  const changes = new MutationObserver((list) =>
    removed.push(...list.map((change) => change.removedNodes.length)),
  );
  changes.observe(track.parentElement!, { childList: true });
  await scroll(200);
  expect(arrows()).toEqual(["Previous"]);
  // A browser goes on from where the focus was lost, which is now before the new arrow.
  expect(removed).toEqual([1, 0]);
  changes.disconnect();
  await scroll(100);
  expect(arrows()).toEqual(["Previous", "Next"]);
});

describe("charts", () => {
  const TYPES = ["bar", "line", "area", "pie", "donut", "scatter"];
  const chart = (type: string, rows = "[{x: 1, y: 3}, {x: 2, y: 5}]", more = "") =>
    `root = Chart("${type}", ${rows}, "x", null${more})`;

  it("are measured once when they are drawn", async () => {
    const watched: Element[] = [];
    const real = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class extends real {
      override observe(element: Element) {
        watched.push(element);
        super.observe(element);
      }
    };
    try {
      await open(chart("bar", '[{x: "a", y: 1, z: 2}]'));
      expect(watched.length).toBeGreaterThan(0);
      expect(new Set(watched).size).toBe(watched.length);
    } finally {
      globalThis.ResizeObserver = real;
    }
  });

  it.each(TYPES)("%s: drawn where a browser's newer parts are missing", async (type) => {
    const { ResizeObserver, matchMedia } = window;
    Object.assign(window, { ResizeObserver: undefined, matchMedia: undefined });
    try {
      const { host, warnings } = await open(chart(type));
      expect(host.querySelector("svg[role=img]")).not.toBeNull();
      const mark = host.querySelector("svg[role=img] path, svg[role=img] circle")!;
      mark.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      await settle();
      expect(warnings).toEqual([]);
    } finally {
      Object.assign(window, { ResizeObserver, matchMedia });
    }
  });

  it("a part too small to add to a stack does not take its round corners", async () => {
    const rounded = async (rows: string) => {
      const { host } = await open(chart("bar", rows, ", null, true"));
      const bars = [...host.querySelectorAll("svg[role=img] path[d*=A], svg[role=img] path[d*=Q]")];
      return bars.length;
    };
    expect(await rounded('[{x: "a", y: 100000000000000000000, z: 1}]')).toBe(1);
    expect(await rounded('[{x: "a", y: 100, z: 0}]')).toBe(1);
  });
});
