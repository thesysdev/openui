/**
 * Reads a page as text that two frameworks can be compared by. Both sides use it: the script that
 * records React (scripts/record-reference.mjs, which runs this file with Node as it is) and the
 * tests that draw the same programs with Vue. It imports nothing, so neither side brings its own.
 */

type Win = Window & typeof globalThis;

const kebab = (name: string) =>
  name
    .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
    .replace(/^(webkit|moz|ms)-/, "-$1-");

/** Inline styles as they were written, per element. */
const styles = new WeakMap<Element, Map<string, string>>();

/** What the page in each frame was sent since it was last read. */
export const posted = new WeakMap<Element, unknown[]>();

/**
 * Keeps every inline style value as written. jsdom's own style object drops what its CSS parser does
 * not know (color-mix, light-dark, a number without a unit), which would hide exactly the mistakes
 * the comparison is for.
 */
export function keepInlineStyles(win: Win) {
  const proxies = new WeakMap<Element, object>();
  const styleOf = (element: Element) => {
    let proxy = proxies.get(element);
    if (proxy) return proxy;
    const values = new Map<string, string>();
    styles.set(element, values);
    const write = (name: string, value: unknown) => {
      if (value == null || value === "") values.delete(name);
      else values.set(name, String(value));
    };
    const methods: Record<string, unknown> = {
      setProperty: (name: string, value: unknown) => write(name, value),
      removeProperty: (name: string) => values.delete(name),
      getPropertyValue: (name: string) => values.get(name) ?? "",
    };
    proxy = new Proxy(methods, {
      has: () => true,
      get: (_, name) =>
        typeof name !== "string"
          ? undefined
          : name in methods
            ? methods[name]
            : name === "cssText"
              ? [...values].map(([key, value]) => `${key}: ${value};`).join(" ")
              : (values.get(kebab(name)) ?? ""),
      set: (_, name, value) => {
        if (name === "cssText") {
          values.clear();
          for (const part of String(value).split(";")) {
            const at = part.indexOf(":");
            if (at > 0) write(part.slice(0, at).trim(), part.slice(at + 1).trim());
          }
        } else if (typeof name === "string") write(kebab(name), value);
        return true;
      },
    });
    proxies.set(element, proxy);
    return proxy;
  };
  for (const type of [win.HTMLElement, win.SVGElement])
    Object.defineProperty(type.prototype, "style", {
      configurable: true,
      get(this: Element) {
        return styleOf(this);
      },
      set(this: Element, value: string) {
        (styleOf(this) as { cssText: string }).cssText = value;
      },
    });
}

/** Attributes that hold ids of other elements. */
const ID_REFERENCES = ["for", "aria-labelledby", "aria-describedby", "aria-controls", "aria-owns"];
const THEME_SCOPE = /\b(openui-intelligent-theme|openui-theme-portal|openui-theme)-([\w-]+)/g;

/**
 * Renames generated ids to id1, id2, ... in the order they appear. The frameworks number them
 * differently, and they show up in class names and label links.
 */
export function idNames() {
  const names = new Map<string, string>();
  return (id: string) => {
    let name = names.get(id);
    if (!name) names.set(id, (name = `id${names.size + 1}`));
    return name;
  };
}

/**
 * What React's page and Vue's say differently on purpose, or by the names of the libraries under
 * them (Radix there, reka-ui here). Each is listed in the README and has a test of its own.
 */
const OTHER_NAMES = [
  ...["data-radix-collection-item", "data-radix-popper-align", "data-radix-popper-side"],
  ...["data-reka-collection-item", "data-active"],
];
/** The full text of a cut label is a <title> here, and a panel of Radix's in React. */
const LABEL = "g[data-state]";
/** Names of a chart's own that nothing reads, and how its parts move from place to place. */
const CHART_STYLES = /^--(color-tk|slice-color)-\d+$|^--_openui-chart-tooltip-position$/;
function chartStyles(styles: Map<string, string>) {
  const out = new Map([...styles].filter(([name]) => !CHART_STYLES.test(name)));
  for (const [name, value] of out) {
    // What is hidden stays where it was, which differs.
    if (/chart-group-opacity$/.test(name) && value === "0") out.delete("transform");
    if (/transition$/.test(name)) {
      const own = value
        .replace("120ms", "0.12s")
        .split(", ")
        .filter((part) => !part.startsWith("transform"));
      if (own.length === 0 || name === "transition") out.delete(name);
      else out.set(name, own.join(", "));
    }
  }
  return out;
}
/** Cards in a RadioGroup: read as text, since the library's own Markdown draws bold and links here. */
const CARD_TEXT = ".openui-option-cards-title, .openui-option-cards-subtitle";
/** The date field is named by its label here; in React it has no name but its date. */
const DATE_FIELD = ".openui-date-picker-trigger";
/** Open menus and calendars. `overlays` tells what they show. */
const OVERLAYS =
  "[data-radix-popper-content-wrapper], [data-reka-popper-content-wrapper], .openui-date-picker-content, .openui-date-picker-reference";

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * An element's content as one string: tags, attributes in alphabetical order, inline styles as
 * written, and text. Comments and the empty text nodes a framework leaves as markers are skipped.
 * A field shows its current value rather than its value attribute.
 */
export const readPage = (root: Element, rename = idNames()) => read([...root.childNodes], rename);

function read(nodes: Node[], rename: (id: string) => string, focused?: Element | null): string {
  const out: string[] = [];
  let text = "";
  const flush = () => {
    if (text) out.push(escape(text));
    text = "";
  };
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      text += node.nodeValue ?? "";
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.matches(OVERLAYS)) return;
    // React keeps a hidden dot for each point of a line.
    if (element.getAttribute("display") === "none" || element.matches("g > title")) return;
    flush();
    const tag = element.localName;
    const attributes = new Map<string, string>();
    for (const { name, value } of element.attributes) attributes.set(name, value);
    for (const name of OTHER_NAMES) attributes.delete(name);
    if (element.matches(DATE_FIELD)) attributes.delete("aria-label");
    if (element.matches(LABEL)) attributes.delete("data-state");
    if (element === focused) attributes.set("focused", "");
    // Each stands alone, so neither their order matters nor whether one is sent twice.
    const messages = new Set(
      posted
        .get(element)
        ?.splice(0)
        .map((one) => JSON.stringify(one)),
    );
    if (messages.size) attributes.set("posted", [...messages].sort().join(" "));
    let own = styles.get(element);
    if (own && /\bopenui-(\w+-)?chart\b/.test(attributes.get("class") ?? ""))
      own = chartStyles(own);
    if (own?.size) {
      attributes.set(
        "style",
        [...own]
          .map(([name, value]) => `${name}: ${value}`)
          .sort()
          .join("; "),
      );
    }
    if (tag === "input" || tag === "textarea" || tag === "select") {
      const field = element as HTMLInputElement;
      attributes.set("value", field.value);
      if (field.type === "checkbox" || field.type === "radio") {
        attributes.delete("checked");
        if (field.checked) attributes.set("checked", "");
      }
      if (field.type === "radio") attributes.set("name", rename(field.name));
    }
    for (const [name, value] of attributes) {
      if (name === "id") attributes.set(name, rename(value));
      // A chart's own parts. A color a program wrote that way leads nowhere, and stays as it is.
      else if (
        /^url\(#.*\)$/.test(value) &&
        element.ownerDocument.getElementById(value.slice(5, -1))
      )
        attributes.set(name, `url(#${rename(value.slice(5, -1))})`);
      else if (ID_REFERENCES.includes(name))
        attributes.set(name, value.split(/\s+/).map(rename).join(" "));
      else if (name === "class")
        attributes.set(
          name,
          value.replace(
            THEME_SCOPE,
            (_, prefix: string, id: string) => `${prefix}-${rename(`${prefix}-${id}`)}`,
          ),
        );
    }
    const list = [...attributes]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, value]) => ` ${name}="${escape(value).replace(/"/g, "&quot;")}"`)
      .join("");
    out.push(`<${tag}${list}>`);
    // A textarea's text is only what resetting a <form> would bring back. Its value is above.
    if (element.matches(CARD_TEXT)) text = element.textContent;
    else if (tag !== "textarea") for (const child of element.childNodes) visit(child);
    flush();
    out.push(`</${tag}>`);
  };
  for (const node of nodes) visit(node);
  flush();
  return out.join("");
}

/** One line per tag, for a readable difference when two pages do not match. */
export const lines = (page: string) => page.replace(/></g, ">\n<").split("\n");

// Kept before `prepareWindow` replaces it.
const { setTimeout: later } = globalThis;
/**
 * Lets the page do what it has put off. Counted in trips around Node's event loop, not in time: a
 * page may need a few of them between two changes, and on a busy computer a timer allows only one.
 */
async function turn() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve));
  await new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      later(resolve, 0);
    };
    port2.postMessage(0);
  });
}

/** Waits until the page has stopped changing: state fills in, icons and KaTeX load. */
export async function settle(win: Win, quietTurns = 3) {
  let changed = false;
  const observer = new win.MutationObserver(() => (changed = true));
  observer.observe(win.document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  for (let quiet = 0, turns = 0; quiet < quietTurns && turns < 200; turns++) {
    changed = false;
    await turn();
    quiet = changed ? 0 : quiet + 1;
  }
  observer.disconnect();
}

/** A short fingerprint of a page (FNV-1a, 64 bits). */
export function fingerprint(text: string) {
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(36);
}

/** The classes goober made, in the order their rules were registered. */
export const ruleOrder = (rules: string) => [...new Set(rules.match(/(?<=[.\s])go\d+/g))];

/** The program as it arrives, `size` characters at a time. */
export const chunks = (source: string, size = 7) =>
  Array.from({ length: Math.ceil(source.length / size) }, (_, i) =>
    source.slice(0, (i + 1) * size),
  );

/** The same "random" numbers on both sides. */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Values JSON cannot carry. */
export function tagged(value: unknown): unknown {
  if (value === undefined) return { $undefined: true };
  if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0)))
    return { $num: Object.is(value, -0) ? "-0" : String(value) };
  if (Array.isArray(value)) return Array.from(value, tagged);
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, tagged(item)]));
  // A lone surrogate does not survive UTF-8.
  if (typeof value === "string" && !value.isWellFormed())
    return { $utf16: Array.from({ length: value.length }, (_, i) => value.charCodeAt(i)) };
  return value;
}

/** Panels drawn at the end of the page, outside the answer they belong to. */
const PANELS = "[data-openui-overlay-root]";
/** What a chart shows about the place the pointer is on. */
const TOOLTIP = ".openui-chart-tooltip-portal";
const CONFETTI = ".openui-intelligent-celebration";

/**
 * What the open menus and calendars show and where the focus is. Their markup comes from other
 * libraries than React's, so they are compared by what a person sees and hears.
 */
function overlays({ body, activeElement }: Document) {
  const state = (element: Element) =>
    [
      element.textContent,
      (element.closest('[aria-selected="true"], [data-state="checked"]') && "chosen") || "",
      (element === activeElement && "focused") || "",
      (element.closest('[aria-disabled="true"]') && "disabled") || "",
    ]
      .filter(Boolean)
      .join(" ");
  const out: string[] = [];
  for (const menu of body.querySelectorAll('[role="listbox"]')) {
    const options = [...menu.querySelectorAll('[role="option"]')].map(state);
    // The menu of years is long: its ends, and what is special.
    const shown = options.filter(
      (option, i) => options.length < 20 || i < 2 || i > options.length - 3 || / /.test(option),
    );
    out.push(`<menu>${shown.map(escape).join(" | ")}</menu>`);
  }
  for (const grid of body.querySelectorAll('[role="grid"]')) {
    const days = [...grid.querySelectorAll("button")];
    const first = days[0].closest("td")!;
    const special = days.map(state).filter((day) => / /.test(day));
    const today = days.find((day) => day.closest("[data-today-unselected]"));
    out.push(
      `<calendar>${grid.getAttribute("aria-label")}: ${days.length} days from ${
        first.cellIndex
      }; ${special.join(", ")}; today ${today?.textContent ?? "not marked"}</calendar>`,
    );
  }
  return out.join("");
}

/**
 * The answer as `readPage` gives it, then each open panel, menu and calendar; the element with the
 * focus says so.
 */
export function readAll(host: Element, rename = idNames()): string {
  const { ownerDocument } = host;
  const { activeElement, body } = ownerDocument;
  const panels = [...body.children].filter((element) =>
    element.matches(`${PANELS}, ${TOOLTIP}, ${CONFETTI}`),
  );
  return (
    read([...host.childNodes, ...panels], rename, activeElement === body ? null : activeElement) +
    overlays(ownerDocument)
  );
}

/** What a user does to a page: the element, by selector, and what happens to it. */
export type Step = {
  /** Looked for in the answer; in the open panels with "panel"; anywhere on the page with "page". */
  on: string;
  in?: "panel" | "page";
  /** Which of the elements that match, from 0. */
  at?: number;
} & (
  | { input: string }
  | { click: true; twice?: true }
  | { press: true }
  | { key: string; shift?: true; composing?: true }
  | { scroll: number }
  | { move: [x: number, y: number] }
  | { leave: true }
  /** An event the browser fires on its own, such as "load" on a photo. */
  | { fire: string }
  /** A message from the page inside a frame, or from another with "stranger". */
  | { says: unknown; stranger?: true }
  | { focus: true }
);

/**
 * Does one step the way a browser reports it: the value changes first, then the event fires. A
 * millisecond passes before it, since Vue ignores listeners added at the very moment of an event.
 */
export async function act(
  root: Element,
  step: Step,
  clock?: { now: () => number; set: (time: number) => void },
) {
  clock?.set(clock.now() + 1);
  const found = [...(step.in ? root.ownerDocument : root).querySelectorAll<HTMLElement>(step.on)];
  const target = found.filter((element) => step.in !== "panel" || element.closest(PANELS))[
    step.at ?? 0
  ];
  if (!target) throw new Error(`nothing on the page matches ${step.on}`);
  const win = target.ownerDocument.defaultView as Win;
  if ("input" in step) {
    // The class's own setter: a framework may shadow it on the element to notice its own writes.
    const type = target.localName === "textarea" ? win.HTMLTextAreaElement : win.HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, "value")!.set!.call(target, step.input);
    target.dispatchEvent(new win.Event("input", { bubbles: true }));
  } else if ("click" in step) {
    target.click();
    // A double click: a browser reports the second on its own, a moment later.
    if (step.twice) {
      await new Promise((resolve) => setImmediate(resolve));
      target.click();
    }
  } else if ("press" in step) {
    target.dispatchEvent(new win.MouseEvent("pointerdown", { bubbles: true, cancelable: true }));
  } else if ("key" in step) {
    const { key, shift: shiftKey, composing: isComposing } = step;
    target.dispatchEvent(
      new win.KeyboardEvent("keydown", {
        key,
        shiftKey,
        isComposing,
        bubbles: true,
        cancelable: true,
      }),
    );
    // A radio that an arrow key moves to is picked only while the key is down.
    await turn();
    (target.ownerDocument.activeElement ?? target).dispatchEvent(
      new win.KeyboardEvent("keyup", { key, shiftKey, bubbles: true }),
    );
  } else if ("move" in step || "leave" in step) {
    // Onto an element, or off it. React listens for the first of each pair, Vue for the second.
    const [clientX, clientY] = "move" in step ? step.move : [0, 0];
    const relatedTarget = target.ownerDocument.body;
    const pair = "move" in step ? ["mouseover", "mouseenter"] : ["mouseout", "mouseleave"];
    for (const [i, name] of pair.entries())
      target.dispatchEvent(
        new win.MouseEvent(name, { clientX, clientY, relatedTarget, bubbles: i === 0 }),
      );
    if ("move" in step)
      target.dispatchEvent(new win.MouseEvent("mousemove", { clientX, clientY, bubbles: true }));
  } else if ("fire" in step) target.dispatchEvent(new win.Event(step.fire));
  else if ("says" in step) {
    const event = new win.MessageEvent("message", { data: step.says });
    const source = step.stranger ? win : (target as HTMLIFrameElement).contentWindow;
    Object.defineProperty(event, "source", { value: source });
    win.dispatchEvent(event);
  } else if ("scroll" in step) {
    target.scrollLeft = step.scroll;
    target.dispatchEvent(new win.Event("scroll"));
  } else target.focus();
}

/** Each field's name for a reader, value and state, whatever it looks like. */
export const readFields = (root: Element) =>
  [...root.querySelectorAll<HTMLInputElement>("input, textarea")].map((field) =>
    [
      field.value,
      field.getAttribute("aria-required") && "required",
      field.getAttribute("aria-invalid") && "invalid",
    ]
      .filter((part) => part !== null)
      .join(" "),
  );
