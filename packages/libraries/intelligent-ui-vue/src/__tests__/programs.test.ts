/** Every program looks the same as with React. */
import { beforeAll, describe, expect, it } from "vitest";
import { library } from "../index";
import { lines } from "./harness/page";
import { reference } from "./harness/reference";
import { drawAll, preload, start } from "./harness/vue";

const { header, cases: programs } = reference("programs");
start(header.clock);
let drawn: Awaited<ReturnType<typeof drawAll>>;

beforeAll(async () => {
  await preload(programs.map(({ page }) => page));
  drawn = await drawAll(programs.map(({ source }) => source));
}, 60_000);

const all = programs.map(({ name, group }, at) => ({ name, group, at }));
const check = ({ at }: { at: number }) => {
  const { page, errors } = programs[at];
  // Compared as a whole first: a list of lines is only worth making when they differ.
  if (drawn[at].page !== page) expect(lines(drawn[at].page)).toEqual(lines(page));
  expect(drawn[at].errors).toEqual(errors);
  expect(drawn[at].warnings).toEqual([]);
};

describe("OpenUI's examples", () => {
  it.each(all.filter(({ group }) => group === "example"))("$name", check);
});

describe("generated programs", () => {
  it.each(all.filter(({ group }) => group === "generated"))("$name", check);
});

it("covers the components of this library", () => {
  const names = library.toSpec().components;
  const used = programs.map(({ source }) => source).join("\n");
  expect(Object.keys(names)).toHaveLength(52);
  expect(Object.keys(names).filter((name) => !used.includes(`${name}(`))).toEqual([]);
  expect(all.filter(({ group }) => group === "example")).toHaveLength(68);
  expect(all).toHaveLength(2794);
});

/** What a program must never get onto the page, whatever React does with it. */
it("lets no value of a program load, run or link to anything", () => {
  // The library's own tick, a drawing written into its CSS in one of a few colors.
  const tick =
    /url\(&quot;data:image\/svg\+xml,%3Csvg [^"&<>()]*?stroke='(white|%23\w{6})'[^"&<>()]*?%3C\/svg%3E&quot;\)/g;
  for (const [at, { page }] of drawn.entries()) {
    const { name } = programs[at];
    expect(page, name).not.toMatch(/<(script|object|embed|image|use|foreignobject)\b/i);
    // A frame is a video, which may use its own site's storage, or the program's own page, which
    // may only run its scripts.
    const template = document.createElement("template");
    template.innerHTML = page;
    for (const frame of template.content.querySelectorAll("iframe")) {
      const [src, srcdoc, sandbox] = ["src", "srcdoc", "sandbox"].map((n) => frame.getAttribute(n));
      if (srcdoc === null) {
        expect(src, name).toMatch(
          /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}(\?start=\d+)?$/,
        );
        expect(sandbox, name).toBe("allow-scripts allow-same-origin allow-popups");
      } else {
        expect(src, name).toBeNull();
        expect(sandbox, name).toBe("allow-scripts");
        expect(srcdoc, name).toMatch(
          /^<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';/,
        );
      }
    }
    const attributes = [...page.replace(/ srcdoc="[^"]*"/g, "").matchAll(/ ([\w:-]+)="([^"]*)"/g)];
    for (const [, attribute, written] of attributes) {
      const value = written.replace(tick, "tick").replace(/^url\(#id\d+\)$/, "own part");
      expect(attribute, name).not.toMatch(/^on/i);
      if (attribute === "href") expect(value, name).toMatch(/^https?:\/\//);
      else if (attribute === "src") expect(value, name).toMatch(/^(https?:\/\/|data:image\/)/);
      // A browser drops a color it cannot read, "javascript:..." too. A url() it would load.
      else if (!/^(class|value|title|alt|posted|placeholder|aria-.*)$/.test(attribute))
        expect(value, `${name}: ${attribute}`).not.toMatch(
          /url\(|image-set\(|@import|[;{}]\s*\w+\s*:\s*url/i,
        );
    }
  }
});
