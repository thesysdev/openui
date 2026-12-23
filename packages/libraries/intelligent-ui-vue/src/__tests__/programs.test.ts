/** Every program that uses only this library's components looks the same as with React. */
import { beforeAll, describe, expect, it } from "vitest";
import { lines } from "./harness/page";
import { reference } from "./harness/reference";
import { drawAll, isBuilt, preload, start } from "./harness/vue";

const { header, cases } = reference("programs");
start(header.clock);
const programs = cases.filter(({ source }) => isBuilt(source));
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
  expect(all.filter(({ group }) => group === "example").length).toBeGreaterThanOrEqual(15);
  expect(all.length).toBeGreaterThan(300);
});

/** What a program must never get onto the page, whatever React does with it. */
it("lets no value of a program load, run or link to anything", () => {
  // The library's own tick, a drawing written into its CSS in one of a few colors.
  const tick =
    /url\(&quot;data:image\/svg\+xml,%3Csvg [^"&<>()]*?stroke='(white|%23\w{6})'[^"&<>()]*?%3C\/svg%3E&quot;\)/g;
  for (const [at, { page }] of drawn.entries()) {
    const { name } = programs[at];
    expect(page, name).not.toMatch(/<(script|iframe|object|embed|image|use|foreignobject)\b/i);
    const attributes = [...page.matchAll(/ ([\w:-]+)="([^"]*)"/g)];
    for (const [, attribute, written] of attributes) {
      const value = written.replace(tick, "tick");
      expect(attribute, name).not.toMatch(/^on/i);
      if (attribute === "href") expect(value, name).toMatch(/^https?:\/\//);
      // A browser drops a color it cannot read, "javascript:..." too. A url() it would load.
      else if (!/^(class|value|title|placeholder|aria-.*)$/.test(attribute))
        expect(value, `${name}: ${attribute}`).not.toMatch(
          /url\(|image-set\(|@import|[;{}]\s*\w+\s*:\s*url/i,
        );
    }
  }
});
