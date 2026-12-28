/** Reads a library's theme: its values, its CSS helpers, and the style tags its provider writes. */
import { idNames, readPage, tagged } from "./page.ts";

type Values = Record<string, string | undefined>;

const kebab = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])([A-Z])/g, "$1-$2")
    .replace(/([a-z])(\d)/g, "$1-$2")
    .toLowerCase();

/** Replaces var(--name, fallback) with its value in `theme`, as a browser would. */
export function resolveVariables(value: string, variables: Map<string, string>): string {
  const at = value.indexOf("var(");
  if (at < 0) return value;
  let depth = 0;
  let comma = -1;
  let end = at + 3;
  for (; end < value.length; end++) {
    if (value[end] === "(") depth++;
    else if (value[end] === ")" && --depth === 0) break;
    else if (value[end] === "," && depth === 1 && comma < 0) comma = end;
  }
  const name = value.slice(at + 4, comma < 0 ? end : comma).trim();
  const fallback = comma < 0 ? "" : value.slice(comma + 1, end).trim();
  return resolveVariables(
    value.slice(0, at) + (variables.get(name) ?? fallback) + value.slice(end + 1),
    variables,
  );
}

const resolved = (tokens: Record<string, string>, theme: Values) => {
  const variables = new Map(
    Object.entries(theme)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([key, value]) => [`--openui-${kebab(key)}`, value]),
  );
  return Object.fromEntries(
    Object.entries(tokens).map(([key, value]) => [key, resolveVariables(value, variables)]),
  );
};

export interface Provider {
  mode?: "light" | "dark";
  lightTheme?: Record<string, string>;
  darkTheme?: Record<string, string>;
}

const brand = { intelligentChart1: "#aa3300", textNeutralPrimary: "#223344" };
/** Providers from the outside in. */
export const PROVIDERS: Record<string, Provider[]> = {
  "no settings": [{}],
  light: [{ mode: "light" }],
  dark: [{ mode: "dark" }],
  "light overrides apply to dark too": [{ mode: "dark", lightTheme: brand }],
  "dark overrides replace them": [
    { mode: "dark", lightTheme: brand, darkTheme: { intelligentRadiusLg: "4px" } },
  ],
  "a nested provider builds on its parent": [
    { mode: "dark", lightTheme: brand },
    { lightTheme: { intelligentChart2: "#0055aa" } },
  ],
  "a nested provider with its own mode": [{ mode: "dark" }, { mode: "light" }],
};

export interface Library {
  tokens: Record<string, string>;
  themes: { light: Values; dark: Values };
  helpers: Record<string, unknown>;
  inputs: Record<string, { input: unknown }[]>;
  settle: () => Promise<void>;
  draw: (providers: Provider[]) => { host: Element; close: () => void };
}

const TAGS = "style[data-openui-theme], style[data-openui-intelligent-theme]";

export async function recordTheme({ tokens, themes, helpers, inputs, settle, draw }: Library) {
  const answers: Record<string, { input: unknown; output: unknown }[]> = {};
  for (const [name, cases] of Object.entries(inputs)) {
    const helper = helpers[name];
    if (typeof helper !== "function") continue;
    answers[name] = cases.map(({ input }) => ({ input, output: tagged(helper(input)) }));
  }
  const providers: Record<string, { page: string; styles: string[] }> = {};
  for (const [name, list] of Object.entries(PROVIDERS)) {
    const view = draw(list);
    await settle();
    const rename = idNames();
    const page = readPage(view.host, rename);
    providers[name] = {
      page,
      styles: [...document.querySelectorAll(TAGS)]
        .map((tag) =>
          (tag.textContent ?? "")
            .replace(
              /(openui-intelligent-theme|openui-theme-portal)-([\w-]+)/g,
              // A theme's two names may share an id or not: that is up to the library.
              (_, prefix: string, id: string) =>
                `${prefix}-${rename(prefix.endsWith("portal") ? `portal ${id}` : id)}`,
            )
            .replace(/\s+/g, " "),
        )
        .sort(),
    };
    view.close();
    if (document.querySelector(TAGS)) throw new Error(`${name}: style tags are left behind`);
  }
  return {
    light: resolved(tokens, themes.light),
    dark: resolved(tokens, themes.dark),
    helpers: answers,
    providers,
    defaults: document.getElementById("openui-defaults")?.textContent?.replace(/\s+/g, " "),
  };
}
