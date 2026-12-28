/**
 * Makes a jsdom window (or a bare global) behave the same on both sides of the comparison, however
 * busy the computer is: time stands still until a step moves it.
 */
import { keepInlineStyles, posted } from "./page.ts";

type Win = Window & typeof globalThis;

/** What a test can change about the window after `prepareWindow`. */
export interface Controls {
  now: () => number;
  /** Moves the clock, and runs the timers that are then due. */
  set: (time: number) => void;
  /** Whether the browser lets the page write to the clipboard. */
  clipboard: (allowed: boolean) => void;
  /** Whether elements have sizes. */
  layout: (sized: boolean) => void;
}

/** React holds back a part that loads late for up to this long; such waits end at once. */
const SHORT = 300;

function stopTimers(targets: (Win | typeof globalThis)[], now: () => number) {
  const { setTimeout: later, clearTimeout: never } = globalThis;
  const waiting = new Map<number, { at: number; every?: number; run: () => void }>();
  const soon = new Map<number, ReturnType<typeof later>>();
  let last = 0;
  let frame = 0;
  const start = (run: () => void, delay = 0, every?: number) => {
    const id = ++last;
    if (every === undefined && !(delay > SHORT))
      soon.set(
        id,
        later(() => {
          soon.delete(id);
          run();
        }, 0),
      );
    else waiting.set(id, { at: now() + delay, every, run });
    return id;
  };
  const stop = (id: number) => {
    never(soon.get(id));
    soon.delete(id);
    waiting.delete(id);
  };
  const timers = {
    setTimeout: (run: (...args: unknown[]) => void, delay?: number, ...args: unknown[]) =>
      start(() => run(...args), delay),
    setInterval: (run: (...args: unknown[]) => void, delay = 0, ...args: unknown[]) =>
      start(() => run(...args), delay, Math.max(delay, 1)),
    clearTimeout: stop,
    clearInterval: stop,
    // Each frame is a second after the one before, so an animation is over in a few.
    requestAnimationFrame: (run: (time: number) => void) => start(() => run((frame += 1000))),
    cancelAnimationFrame: stop,
  };
  for (const target of targets) Object.assign(target, timers);
  /** Runs what is due by `time`, in order; `at` is told the time of each. */
  return (time: number, at: (time: number) => void) => {
    for (;;) {
      const due = [...waiting]
        .filter(([, timer]) => timer.at <= time)
        .sort(([a, one], [b, two]) => one.at - two.at || a - b)[0];
      if (!due) return;
      const [id, timer] = due;
      at(timer.at);
      if (timer.every === undefined) waiting.delete(id);
      else timer.at += timer.every;
      timer.run();
    }
  };
}

/** The button of a chart's legend is as wide as what it says: 20px a letter. */
const LEGEND_BUTTON = ".openui-default-legend-toggle-button";

const CHARTS =
  ".openui-bar-chart, .openui-line-chart, .openui-area-chart, .openui-pie-chart, .openui-scatter-chart, .openui-chart-with-stacked-legend";

/**
 * Sizes for a row that scrolls sideways, since jsdom has none: an element is as wide as its style
 * says, an option as its text, anything else 300px; each starts where the one before it ends.
 */
function layOut(win: Win) {
  const { prototype } = win.HTMLElement;
  let sized = false;
  const width = (element: HTMLElement) =>
    parseFloat(element.style.width) ||
    (element.getAttribute("role") === "radio" ? 24 + 10 * element.textContent.length : 300);
  const total = (elements: Iterable<Element>) =>
    [...elements].reduce((sum, element) => sum + width(element as HTMLElement), 0);
  const start = (element: HTMLElement) => {
    const all = [...(element.parentElement?.children ?? [])];
    return total(all.slice(0, all.indexOf(element)));
  };
  const content = (element: HTMLElement) => Math.max(width(element), total(element.children));
  // A chart always has a width, or it would draw nothing to compare, and so does its legend's button.
  const always = (element: HTMLElement) =>
    element.matches(CHARTS)
      ? 480
      : element.matches(LEGEND_BUTTON)
        ? 20 * element.textContent.length
        : 0;
  const sizes: Record<string, (element: HTMLElement) => number> = {
    offsetWidth: width,
    clientWidth: width,
    scrollWidth: content,
    offsetLeft: start,
  };
  for (const [name, size] of Object.entries(sizes))
    Object.defineProperty(prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return sized ? size(this) : name === "clientWidth" ? always(this) : 0;
      },
    });
  Object.defineProperties(win.document.documentElement, {
    clientWidth: { value: win.innerWidth },
    clientHeight: { value: win.innerHeight },
  });
  const { getBoundingClientRect } = prototype;
  prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (!sized) return getBoundingClientRect.call(this);
    return new win.DOMRect(start(this) - (this.parentElement?.scrollLeft ?? 0), 0, width(this), 40);
  };
  const scroll = (element: Element, to: number) => {
    const row = element as HTMLElement;
    row.scrollLeft = Math.min(Math.max(to, 0), content(row) - width(row));
    row.dispatchEvent(new win.Event("scroll"));
  };
  win.Element.prototype.scrollTo = function (this: Element, options?: ScrollToOptions | number) {
    if (sized && typeof options === "object") scroll(this, options.left ?? 0);
  };
  win.Element.prototype.scrollBy = function (this: Element, options?: ScrollToOptions | number) {
    if (sized && typeof options === "object") scroll(this, this.scrollLeft + (options.left ?? 0));
  };
  return (on: boolean) => {
    sized = on;
  };
}

/** jsdom takes 20 ms to work out a style, which charts ask for all the time. */
function rememberStyles(win: Win) {
  const { getComputedStyle } = win;
  const known = new Map<string, CSSStyleDeclaration>();
  win.getComputedStyle = (element, pseudo) => {
    const own = element.getAttribute("class");
    if (!own || !element.closest(CHARTS)) return getComputedStyle.call(win, element, pseudo);
    let style = known.get(own);
    if (!style) known.set(own, (style = getComputedStyle.call(win, element, pseudo)));
    return style;
  };
}

/** Frames load nothing here, and do not answer. What they are sent is kept to be read. */
function quietFrames(win: Win) {
  const windows = new WeakMap<Element, object>();
  Object.defineProperty(win.HTMLIFrameElement.prototype, "contentWindow", {
    configurable: true,
    get(this: Element) {
      if (!this.isConnected) return null;
      let inside = windows.get(this);
      if (!inside) {
        posted.set(this, []);
        const postMessage = (message: unknown) => void posted.get(this)!.push(message);
        windows.set(this, (inside = { postMessage }));
      }
      return inside;
    },
  });
}

export function prepareWindow(win: Win, clock: number): Controls {
  let time = clock;
  let copies = true;
  let layout = (_: boolean) => {};
  const RealDate = win.Date;
  // @Now, @Today and the double-send guard give the same answers.
  win.Date = class extends RealDate {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [time]) as [number]));
    }
    static override now() {
      return time;
    }
  } as DateConstructor;
  let runDue: ReturnType<typeof stopTimers> | undefined;
  if (win.document) {
    runDue = stopTimers([win, globalThis], () => time);
    // React's scheduler times itself, and puts work off once it has taken a while.
    for (const { performance } of [win, globalThis]) performance.now = () => time;
    keepInlineStyles(win);
    // jsdom has neither a canvas nor layout. Charts measure their labels with one: 6px a letter.
    win.HTMLCanvasElement.prototype.getContext = (() => ({
      font: "",
      letterSpacing: "",
      measureText: (text: string) => ({ width: 6 * text.length }),
    })) as unknown as HTMLCanvasElement["getContext"];
    // Nor can it follow a path, which React's dots do. They are then put at their point.
    Object.assign(win.SVGElement.prototype, {
      getTotalLength: () => 0,
      getPointAtLength: () => ({ x: Infinity, y: 0 }),
    });
    win.ResizeObserver ??= class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    // A reader who wants no movement, so nothing is recorded on its way to its place.
    win.matchMedia ??= ((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    })) as unknown as Win["matchMedia"];
    layout = layOut(win);
    quietFrames(win);
    rememberStyles(win);
    // Menus use these, and jsdom has none of them.
    const { prototype } = win.Element;
    prototype.hasPointerCapture ??= () => false;
    prototype.setPointerCapture ??= () => {};
    prototype.releasePointerCapture ??= () => {};
    prototype.scrollIntoView ??= () => {};
    Object.defineProperty(win.HTMLElement.prototype, "innerText", {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent;
      },
    });
    Object.defineProperty(win.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () => (copies ? Promise.resolve() : Promise.reject(new Error("refused"))),
      },
    });
  }
  return {
    now: () => time,
    set: (next) => {
      runDue?.(next, (at) => (time = at));
      time = next;
    },
    clipboard: (allowed) => (copies = allowed),
    layout,
  };
}
