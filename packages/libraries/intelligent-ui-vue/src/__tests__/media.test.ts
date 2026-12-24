/** What the recordings of React cannot show about charts, photos, cards, confetti and frames. */
import { Renderer } from "@openuidev/vue-lang";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, h, nextTick } from "vue";
import { renderToString } from "vue/server-renderer";
import { documentFor } from "../common/components/HtmlView/document";
import { library } from "../index";
import { act, posted } from "./harness/page";
import { reference } from "./harness/reference";
import { closeAll, draw, hydrate, settle, start } from "./harness/vue";

const clock = start(reference("programs").header.clock);
afterEach(closeAll);

const page = async (source: string) => {
  const view = draw(source);
  await settle();
  expect(view.warnings).toEqual([]);
  return view;
};
const all = (host: Element, selector: string) => [...host.querySelectorAll<HTMLElement>(selector)];
const texts = (host: Element, selector: string) => all(host, selector).map((e) => e.textContent);

describe("Chart", () => {
  const NAMES = `[{place: "The old lighthouse at the end of the harbour", km: 4}, {place: "Botanical garden", km: 11}, {place: "Pier", km: 7}, {place: "Museum of everyday things", km: 3}, {place: "Castle", km: 9}, {place: "Observatory on the hill", km: 5}]`;

  it.each(["bar", "line", "area"])(
    "says the whole of a name it cut short, as a %s",
    async (type) => {
      const { host } = await page(`root = Chart("${type}", ${NAMES})`);
      const titles = texts(host, "g > title");
      expect(titles).toContain("The old lighthouse at the end of the harbour");
      // "Pier" fits, so there is nothing more to say.
      expect(titles).not.toContain("Pier");
    },
  );

  it.each(["bar", "line", "area", "scatter", "pie", "donut"])(
    "draws no number that is not one, whatever the data, as a %s",
    async (type) => {
      const broken = [
        "[]",
        "null",
        "[null]",
        '"text"',
        "[{}]",
        "[{a: null}]",
        "[{a: {b: 1}, c: [1]}]",
        '[{a: "x", b: 1e999}, {a: "y", b: 3}]',
        '[{a: "x", b: -1e999}]',
        '[{a: "", b: 0}]',
      ];
      for (const data of broken)
        for (const rest of ["", ", null, null, null, true, 0"]) {
          const { host } = await page(
            `root = Col([Chart("${type}", ${data}${rest}), Text("Below")])`,
          );
          expect(host.innerHTML, data).not.toMatch(/NaN|Infinity|undefined/);
          expect(host.textContent, data).toContain("Below");
        }
    },
  );

  it("ends somewhere, however high it is asked to be", async () => {
    for (const height of ["1e999", "1e300", "999999999"]) {
      const { host } = await page(
        `root = Chart("bar", [{a: "x", b: 1}], null, null, null, false, ${height})`,
      );
      expect(all(host, "svg")[0].getAttribute("height")).toBe("10000");
    }
  });

  it("follows its width, though not while the browser hands out sizes", async () => {
    const tell = new Map<Element, (width: number) => void>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private report: (entries: object[]) => void) {}
        observe(el: Element) {
          tell.set(el, (width) => this.report([{ contentRect: { width, height: 100 } }]));
        }
        disconnect() {}
      },
    );
    const { host } = await page('root = Chart("bar", [{day: "Mon", km: 12}])');
    vi.unstubAllGlobals();
    const width = () => host.querySelector("svg")!.getAttribute("width");
    const before = width();
    for (const [el, say] of tell) if (el.matches(".openui-bar-chart")) say(300);
    await nextTick();
    expect(width()).toBe(before);
    await settle();
    expect(width()).not.toBe(before);
  });

  it("has a legend that can always be brought back", async () => {
    const { host } = await page(
      'root = Chart("bar", [{day: "Mon", km: 12, hours: 3}, {day: "Tue", km: 9, hours: 4}])',
    );
    const item = { on: ".openui-default-legend-item" };
    const bars = () => all(host, "path.openui-bar-chart-bar").length;
    expect(bars()).toBe(4);
    await act(host, { ...item, click: true }, clock);
    await settle();
    expect(bars()).toBe(2);
    await act(host, { ...item, at: 1, click: true }, clock);
    await settle();
    // The last one stays.
    expect(bars()).toBe(2);
    await act(host, { ...item, click: true }, clock);
    await settle();
    expect(bars()).toBe(4);
  });

  it("puts its panel where there is room for it", async () => {
    const { host } = await page('root = Chart("bar", [{day: "Mon", km: 12}])');
    const { prototype } = HTMLElement;
    const size = (name: "offsetWidth" | "offsetHeight", value: number) =>
      vi.spyOn(prototype, name, "get").mockReturnValue(value);
    size("offsetWidth", 200);
    size("offsetHeight", 100);
    const at = async (x: number, y: number) => {
      await act(host, { on: ".openui-bar-chart-hit-target", move: [x, y] }, clock);
      await settle();
      return document.querySelector<HTMLElement>(".openui-chart-tooltip-portal")!.style.transform;
    };
    // The window is 1024 by 768 here.
    expect(await at(300, 300)).toBe("translate(320px, 300px)");
    expect(await at(1000, 300)).toBe("translate(780px, 300px)");
    expect(await at(300, 760)).toBe("translate(320px, 660px)");
    expect(await at(1000, 760)).toBe("translate(780px, 660px)");
    expect(await at(300, 2)).toBe("translate(320px, 8px)");
    vi.restoreAllMocks();
  });

  it("takes its panel with it when it leaves the page", async () => {
    const { host } = await page(
      'root = Col([$on ? Chart("pie", [{a: "x", b: 1}, {a: "y", b: 2}]) : null, Button("Hide", @Set($on, false))])\n$on = true',
    );
    await act(host, { on: ".openui-pie-chart-hitbox", move: [50, 50] }, clock);
    await settle();
    expect(all(document.body, ".openui-chart-tooltip-portal")).toHaveLength(1);
    await act(host, { on: "button", click: true }, clock);
    await settle();
    expect(all(document.body, ".openui-chart-tooltip-portal")).toHaveLength(0);
  });
});

describe("HtmlView", () => {
  const source =
    'root = Col([HtmlView("<p>Hi</p>", null, "Game", {level: $n}), Button("More", @Set($n, $n + 1))])\n$n = 1';

  it("is not loaded while it is still being written", async () => {
    const view = draw('root = HtmlView("<p>H', { streaming: true });
    await settle();
    expect(all(view.host, "iframe")).toHaveLength(0);
    expect(view.host.textContent).toContain("Preparing the interactive view");
    view.stream('root = HtmlView("<p>Hi</p>")', false);
    await settle();
    expect(all(view.host, "iframe")).toHaveLength(1);
  });

  it("keeps its page while its data changes, and starts again with another page", async () => {
    const { host } = await page(source);
    const [frame] = all(host, "iframe");
    await act(host, { on: "button", click: true }, clock);
    await settle();
    expect(all(host, "iframe")[0]).toBe(frame);
    expect(posted.get(frame)).toContainEqual({ level: 2 });
  });

  it("has the sandbox before the page", async () => {
    // A browser reads the sandbox when the page starts to load.
    const order: string[] = [];
    const set = Element.prototype.setAttribute;
    const spy = vi.spyOn(Element.prototype, "setAttribute").mockImplementation(function (
      this: Element,
      name,
      value,
    ) {
      if (this.localName === "iframe") order.push(name);
      set.call(this, name, value);
    });
    const { host } = await page(source);
    spy.mockRestore();
    const [frame] = all(host, "iframe");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(order).toContain("sandbox");
    if (order.includes("srcdoc"))
      expect(order.indexOf("sandbox")).toBeLessThan(order.indexOf("srcdoc"));
  });

  it("puts its policy before anything a program wrote, which cannot refresh it away", () => {
    const html = '<meta http-equiv="refresh" content="0;url=https://example.com"><p>Hi</p>';
    const text = documentFor(html, "dark");
    expect(text.indexOf("Content-Security-Policy")).toBeLessThan(text.indexOf("<script"));
    expect(text.indexOf("Content-Security-Policy")).toBeLessThan(text.indexOf("<p>Hi</p>"));
    expect(text).not.toMatch(/http-equiv="refresh"/i);
    expect(text).toContain("color-scheme:dark");
  });
});

describe("Celebration", () => {
  const confetti = () => all(document.body, ".openui-intelligent-celebration").length;

  it("waits for the answer to be finished", async () => {
    const source = "root = Celebration($won)\n$won = ";
    const view = draw(`${source}false`, { streaming: true });
    await settle();
    document.dispatchEvent(new Event("pointerdown"));
    view.stream(`${source}true`, true);
    await settle();
    expect(confetti()).toBe(0);
  });

  it("leaves nothing behind when it leaves the page during a burst", async () => {
    const view = await page(
      'root = Col([Celebration($won), Button("Win", @Set($won, true))])\n$won = false',
    );
    await act(view.host, { on: "button", press: true }, clock);
    await act(view.host, { on: "button", click: true }, clock);
    await settle();
    expect(confetti()).toBe(1);
    view.close();
    expect(confetti()).toBe(0);
  });
});

describe("Image", () => {
  it("asks for a photo again that loaded before the page came alive", async () => {
    const source = 'root = Image("https://example.com/lake.jpg", "A lake")';
    const complete = vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(true);
    const src = vi.spyOn(HTMLImageElement.prototype, "src", "set");
    vi.stubGlobal("window", undefined);
    const html = await renderToString(
      createSSRApp({ render: () => h(Renderer, { response: source, library }) }),
    );
    vi.unstubAllGlobals();
    const { host, warnings } = hydrate(source, html);
    await nextTick();
    expect(src).toHaveBeenCalledWith("https://example.com/lake.jpg");
    expect(warnings).toEqual([]);
    expect(all(host, "img")).toHaveLength(1);
    complete.mockRestore();
    src.mockRestore();
  });

  it("sets the address last, so it loads with everything before it", async () => {
    const { host } = await page('root = Image("https://example.com/lake.jpg", "A lake")');
    const names = all(host, "img")[0].getAttributeNames();
    expect(names.at(-1)).toBe("src");
  });
});
