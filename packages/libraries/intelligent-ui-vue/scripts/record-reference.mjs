/**
 * Records what the React library (../intelligent-ui) does, for the Vue tests to compare with:
 *
 *   pnpm run record
 *
 * It draws every program in jsdom and writes reference/*.json and reference/prompt.txt. The tests
 * read only those files, so they need no React, and a change to the React library shows up here
 * rather than in someone else's pull request. Build the packages first, and use the Node version of
 * the repository's CI: dates and number formats come from Node's own data.
 *
 * The inputs are OpenUI's: the example programs, function calls and Markdown texts of
 * ../intelligent-ui-kotlin, and the programs in ./programs.mjs. `--check` compares instead of writing.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import {
  act,
  chunks,
  fingerprint,
  idNames,
  readAll,
  readFields,
  readPage,
  ruleOrder,
  seededRandom,
  settle,
  tagged,
} from "../src/__tests__/harness/page.ts";
import { prepareWindow } from "../src/__tests__/harness/window.ts";
import { EXTRA_EXAMPLES, FORMS, INTERACTIONS, programsFor } from "./programs.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const output = join(here, "../reference");
const react = join(here, "../../intelligent-ui");
const inputs = join(
  here,
  "../../intelligent-ui-kotlin/openui-intelligent-ui/src/test/resources/fixtures",
);
const ZONES = ["UTC", "America/New_York", "Asia/Kolkata", "Australia/Lord_Howe"];
const CLOCK = 1791581400000;
const SEED = 24301;

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const fromReact = createRequire(join(react, "package.json"));
const reactModule = (path) => import(pathToFileURL(join(react, "dist", path)).href);
/** The part of `list` that share `at` of `of` handles. */
const share = (list, at, of) => list.filter((_, i) => i % of === at);

// ─── Drawing with React ───

/** A window with React in it, and `mount`, which draws an element the way an app does. */
async function browser() {
  const { JSDOM } = createRequire(import.meta.url)("jsdom");
  const { window } = new JSDOM("<!doctype html><html><head></head><body></body></html>", {
    url: "https://app.example/",
    pretendToBeVisual: true,
  });
  const clock = prepareWindow(window, CLOCK);
  for (const name of Object.getOwnPropertyNames(window))
    if (!(name in globalThis) && !name.startsWith("_")) globalThis[name] = window[name];
  const own = ["Event", "CustomEvent", "MouseEvent", "KeyboardEvent", "EventTarget"];
  for (const name of ["window", "document", "navigator", ...own])
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: name === "window" ? window : window[name],
    });
  globalThis.Date = window.Date;
  // Icons load on first use, and how long that takes depends on the computer. Loaded here,
  // before the library reads this map, they are always there a moment later.
  const { default: load } = await import(pathToFileURL(lucideMap()).href);
  await Promise.all(
    Object.keys(load).map(async (name) => {
      const icon = await load[name]();
      load[name] = () => Promise.resolve(icon);
    }),
  );
  const React = (await import(pathToFileURL(fromReact.resolve("react")).href)).default;
  const { createRoot } = await import(pathToFileURL(fromReact.resolve("react-dom/client")).href);
  const mount = (element) => {
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    root.render(element);
    return {
      host,
      render: (next) => root.render(next),
      close: () => {
        root.unmount();
        host.remove();
      },
    };
  };
  // KaTeX too: the first formula waits for it.
  const { MathBlock } = await reactModule("components/Math/Math.mjs");
  const formula = mount(React.createElement(MathBlock, { tex: "x" }));
  for (let i = 0; i < 100 && !document.querySelector(".katex"); i++) await settle(window);
  if (!document.querySelector(".katex")) throw new Error("KaTeX did not load");
  formula.close();
  await settle(window);
  return { window, clock, React, mount };
}

const lucideMap = () =>
  createRequire(fromReact.resolve("@openuidev/react-components")).resolve(
    "lucide-react/dynamicIconImports.mjs",
  );

/** React's component package, which the library draws icons, buttons and tables with. */
const components = pathToFileURL(
  fromReact.resolve("@openuidev/react-components").replace(/\.cjs$/, ".mjs"),
).href;

/** Draws programs through OpenUI's React renderer. */
async function renderer() {
  const page = await browser();
  const { library } = await reactModule("index.mjs");
  const { Renderer } = await import(
    pathToFileURL(fromReact.resolve("@openuidev/react-lang").replace(/\.cjs$/, ".mjs")).href
  );
  const draw = (source, options = {}) => {
    const events = [];
    const errors = [];
    const element = (response, isStreaming) =>
      page.React.createElement(Renderer, {
        response,
        library,
        isStreaming,
        onAction: (event) => events.push(tagged(event)),
        onStateUpdate: (state) => events.push({ state: tagged(state) }),
        onError: (list) => errors.splice(0, errors.length, ...list.map((error) => error.code)),
      });
    const view = page.mount(element(source, options.streaming ?? false));
    return {
      ...view,
      events,
      errors,
      stream: (next, streaming) => view.render(element(next, streaming)),
    };
  };
  return { ...page, library, draw };
}

// ─── The parts of the reference ───

const examples = () => [
  ...readdirSync(join(inputs, "Examples"))
    .sort()
    .map((file) => ({
      name: file.replace(/\.oui$/, ""),
      source: readFileSync(join(inputs, "Examples", file), "utf8")
        .replace(/^\s*\/\/.*\n/gm, "")
        .trim(),
    })),
  ...EXTRA_EXAMPLES,
];

const parts = {
  /** The library's spec and the system prompt a model is given. */
  async spec() {
    const { library, promptOptions } = await reactModule("index.mjs");
    const { generateSystemPrompt } = fromReact("@openuidev/react-lang");
    const spec = library.toSpec();
    return { spec, prompt: generateSystemPrompt({ library: spec, promptOptions }) };
  },

  /** Every recorded function call, answered in one time zone. */
  async functions(at) {
    const zone = ZONES[at];
    const { functions } = await reactModule("lib/functions/index.mjs");
    const { evaluateCalls } = await import("../src/__tests__/harness/calls.ts");
    const core = await import("@openuidev/lang-core");
    const runtime = await import("@openuidev/lang-core/runtime");
    prepareWindow(globalThis, CLOCK);
    return evaluateCalls({ ...core, ...runtime }, functions, callInputs(), () =>
      seededRandom(SEED),
    ).map((answer) => ({ zone, ...answer }));
  },

  /** Every Markdown text, drawn. */
  async markdown(at, of) {
    const { React, mount, window } = await browser();
    const { Markdown } = await reactModule("components/Markdown/Markdown.mjs");
    const cases = share(readJson(join(inputs, "intelligent-ui-markdown.json")).cases, at, of);
    const out = [];
    for (let i = 0; i < cases.length; i += 250) {
      const some = cases.slice(i, i + 250);
      const view = mount(
        some.map(({ source }, key) =>
          React.createElement("section", { key }, React.createElement(Markdown, { text: source })),
        ),
      );
      await settle(window);
      some.forEach(({ label, source }, j) =>
        out.push({ label, source, page: readPage(view.host.children[j]) }),
      );
      view.close();
    }
    return out;
  },

  /** Theme values, the helpers that turn a program's values into CSS, and the style tags. */
  async theme() {
    const { React, mount, window } = await browser();
    const { recordTheme } = await import("../src/__tests__/harness/theme.ts");
    const { ThemeProvider } = await reactModule("index.mjs");
    const base = await import(components);
    const own = await reactModule("components/ThemeProvider/defaultThemes.mjs");
    const helpers = {
      ...(await reactModule("shared/props.mjs")),
      ...(await reactModule("shared/color.mjs")),
      ...(await reactModule("shared/url.mjs")),
    };
    return recordTheme({
      tokens: (await reactModule("shared/tokens.mjs")).tokens,
      themes: {
        light: { ...base.defaultLightTheme, ...own.defaultLightTheme },
        dark: { ...base.defaultDarkTheme, ...own.defaultDarkTheme },
      },
      helpers,
      inputs: readJson(join(inputs, "intelligent-ui-theme.json")).cases,
      settle: () => settle(window),
      draw: (providers) => {
        const view = mount(
          providers.reduceRight(
            (children, props) => React.createElement(ThemeProvider, props, children),
            React.createElement("p", null, "Inside"),
          ),
        );
        return view;
      },
    });
  },

  /** The order the CSS rules are registered in, which decides between two that apply equally. */
  async styles() {
    await browser();
    await reactModule("index.mjs");
    const { rules } = globalThis[Symbol.for("@openuidev/react-components/styles")];
    return { order: ruleOrder(rules) };
  },

  /** The drawing for each icon name, and for its words in reverse, which React matches too. */
  async icons() {
    const { React, mount, window } = await browser();
    const { IconWrapper } = await import(components);
    const { default: all } = await import(pathToFileURL(lucideMap()).href);
    const names = Object.keys(all).flatMap((name) => {
      const reversed = name.split("-").reverse().join("-");
      return reversed === name ? [name] : [name, reversed];
    });
    const view = mount(
      [...new Set(names)].map((name) =>
        React.createElement(
          "i",
          { key: name, title: name },
          React.createElement(IconWrapper, { name }),
        ),
      ),
    );
    await settle(window);
    const cases = [...view.host.children].map((item) => ({
      name: item.title,
      class: item.firstElementChild.getAttribute("class"),
      drawing: fingerprint(readPage(item).replace(/ class="[^"]*"/, "")),
    }));
    return { cases };
  },

  /** OpenUI's examples and the generated programs, once the page has settled. */
  async programs(at, of) {
    const { window, library, draw } = await renderer();
    const { $defs } = library.toJSONSchema();
    const programs = [
      ...examples().map((example) => ({ ...example, group: "example" })),
      ...Object.keys(library.components).flatMap((name) =>
        programsFor(name, $defs[name]).map((program) => ({ ...program, group: "generated" })),
      ),
    ];
    const out = [];
    for (const { name, group, source } of share(programs, at, of)) {
      // Shown when this process fails or hangs.
      console.error(name);
      const view = draw(source);
      await settle(window);
      out.push({ name, group, source, errors: view.errors.slice(), page: readPage(view.host) });
      view.close();
    }
    return out;
  },

  /** OpenUI's examples as they stream in: a fingerprint of the page after every 7 characters. */
  async streaming(at, of) {
    const { window, draw } = await renderer();
    const out = [];
    for (const { name, source } of share(examples(), at, of)) {
      const steps = [];
      const view = draw("", { streaming: true });
      for (const part of chunks(source)) {
        view.stream(part, true);
        await settle(window, 2);
        steps.push(fingerprint(readPage(view.host)));
      }
      view.stream(source, false);
      await settle(window);
      out.push({ name, steps, page: readPage(view.host) });
      view.close();
    }
    return out;
  },

  /** The page and what the app was told after each thing a user does. */
  async interactions() {
    const { window, clock, draw } = await renderer();
    const out = [];
    for (const { name, source, steps, clipboard = true, layout = false } of INTERACTIONS) {
      // Shown when this process fails or hangs.
      console.error(name);
      clock.set(CLOCK);
      clock.clipboard(clipboard);
      clock.layout(layout);
      const view = draw(source);
      await settle(window);
      const rename = idNames();
      const after = [{ page: readAll(view.host, rename), events: view.events.splice(0) }];
      for (const step of steps) {
        if ("wait" in step) clock.set(clock.now() + step.wait);
        else await act(view.host, step, clock);
        await settle(window);
        after.push({ page: readAll(view.host, rename), events: view.events.splice(0) });
      }
      out.push({ name, source, clipboard, layout, steps, after });
      view.close();
    }
    return out;
  },

  /** What the app is told, and what the fields hold, after each thing a user does in a form. */
  async forms() {
    const { window, clock, draw } = await renderer();
    const out = [];
    for (const { name, source, steps, streaming = false } of FORMS) {
      clock.set(CLOCK);
      const view = draw(source, { streaming });
      await settle(window);
      const after = [{ fields: readFields(view.host), events: view.events.splice(0) }];
      for (const step of steps) {
        if ("wait" in step) clock.set(clock.now() + step.wait);
        else if ("program" in step) view.stream(step.program, step.streaming ?? false);
        else await act(view.host, step, clock);
        await settle(window);
        after.push({ fields: readFields(view.host), events: view.events.splice(0) });
      }
      out.push({ name, source, streaming, steps, after });
      view.close();
    }
    return out;
  },
};

/** The distinct function calls: the same call was recorded once per time zone where it differed. */
function callInputs() {
  const calls = new Map();
  for (const { function: name, source } of readJson(join(inputs, "intelligent-ui-functions.json"))
    .cases)
    calls.set(source, { function: name, source });
  return [...calls.values()];
}

// ─── Putting the parts together ───

/** A page's class lists are long and repeat: each is stored once, and pages refer to it by number. */
function shortClasses(cases) {
  const classes = new Map();
  for (const item of cases)
    item.page = item.page.replace(/ class="([^"]*)"/g, (_, list) => {
      if (!classes.has(list)) classes.set(list, classes.size);
      return ` class=${classes.get(list)}`;
    });
  return { classes: [...classes.keys()], cases };
}

/** One entry for a call that answers the same in every zone, else one for each. */
function mergeZones(zones) {
  return zones[0].flatMap((first, i) => {
    const answers = zones.map((zone) => zone[i]);
    const { zone: _, ...anywhere } = first;
    const same = answers.every(({ zone: _, ...answer }) => isDeepStrictEqual(answer, anywhere));
    return same ? [anywhere] : answers;
  });
}

/** Undoes `share`. */
const interleave = (shares) =>
  Array.from({ length: Math.max(...shares.map((list) => list.length)) }, (_, i) =>
    shares.flatMap((list) => (i < list.length ? [list[i]] : [])),
  ).flat();

/** Runs a part in its own Node, so parts run side by side and none sees another's page. */
function run(directory, part, at, of) {
  const file = join(directory, `${part}-${at}.json`);
  const args = ["--no-warnings", fileURLToPath(import.meta.url), "--part", part, at, of, file];
  const env = {
    ...process.env,
    NODE_ENV: "development",
    TZ: part === "functions" ? ZONES[at] : "UTC",
    LC_ALL: "en_US.UTF-8",
  };
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args.map(String), {
      env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 120_000,
    });
    let log = "";
    child.stdout.on("data", (data) => (log += data));
    child.stderr.on("data", (data) => (log += data));
    child.on("close", (code) =>
      code === 0
        ? resolve(readJson(file))
        : reject(new Error(`${part} ${at} failed, or took over 2 minutes:\n${log.slice(-2000)}`)),
    );
  });
}

async function main() {
  const started = performance.now();
  const directory = mkdtempSync(join(tmpdir(), "intelligent-ui-reference-"));
  const width = {
    spec: 1,
    theme: 1,
    styles: 1,
    icons: 1,
    interactions: 1,
    forms: 1,
    functions: 4,
    markdown: 2,
    programs: 4,
  };
  width.streaming = 6;
  const jobs = Object.entries(width)
    .flatMap(([part, of]) => Array.from({ length: of }, (_, at) => ({ part, at, of })))
    // The longest first.
    .sort((a, b) => b.of - a.of);
  const results = {};
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift())
      (results[job.part] ??= [])[job.at] = await run(directory, job.part, job.at, job.of);
  };
  try {
    await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, next));
  } finally {
    rmSync(directory, { recursive: true });
  }

  const [{ spec, prompt }] = results.spec;
  const header = {
    library: `${spec.root && "@openuidev/intelligent-ui-library"} ${readJson(join(react, "package.json")).version}`,
    react: readJson(fromReact.resolve("react/package.json")).version,
    node: process.versions.node,
    icu: process.versions.icu,
    unicode: process.versions.unicode,
    clock: CLOCK,
  };
  const files = {
    "spec.json": spec,
    "prompt.txt": prompt,
    "functions.json": { header, zones: ZONES, seed: SEED, cases: mergeZones(results.functions) },
    "markdown.json": { header, ...shortClasses(interleave(results.markdown)) },
    "theme.json": { header, ...results.theme[0] },
    "styles.json": { header, ...results.styles[0] },
    "icons.json": { header, ...results.icons[0] },
    "programs.json": { header, ...shortClasses(interleave(results.programs)) },
    "streaming.json": { header, ...shortClasses(interleave(results.streaming)) },
    "interactions.json": { header, cases: results.interactions[0] },
    "forms.json": { header, cases: results.forms[0] },
  };
  const check = process.argv.includes("--check");
  mkdirSync(output, { recursive: true });
  let differ = 0;
  for (const [name, content] of Object.entries(files)) {
    const text = typeof content === "string" ? content : print(content);
    const path = join(output, name);
    if (!check) writeFileSync(path, text);
    else if (readFileSync(path, "utf8") !== text) {
      differ++;
      console.error(`${name} differs`);
    }
    console.info(name.padEnd(20), `${(text.length / 1024).toFixed(0)} KB`);
  }
  const { cases } = files["programs.json"];
  console.info(
    `${files["functions.json"].cases.length} function answers, ${files["markdown.json"].cases.length} Markdown texts,`,
    `${cases.filter((c) => c.group === "example").length} examples, ${cases.filter((c) => c.group === "generated").length} generated programs,`,
    `${files["interactions.json"].cases.length} interactions, in ${((performance.now() - started) / 1000).toFixed(0)} s`,
  );
  if (differ) process.exitCode = 1;
}

/** JSON with one case per line: a change shows as that case. */
function print(content) {
  if (Array.isArray(content) || !("header" in content))
    return `${JSON.stringify(content, null, 2)}\n`;
  const entries = Object.entries(content).map(([key, value]) =>
    Array.isArray(value)
      ? `${JSON.stringify(key)}: [\n${value.map((item) => JSON.stringify(item)).join(",\n")}\n]`
      : `${JSON.stringify(key)}: ${JSON.stringify(value)}`,
  );
  return `{\n${entries.join(",\n")}\n}\n`;
}

const at = process.argv.indexOf("--part");
if (at < 0) await main();
else {
  const [part, index, of, file] = process.argv.slice(at + 1);
  writeFileSync(file, JSON.stringify(await parts[part](Number(index), Number(of))));
  process.exit(0);
}
