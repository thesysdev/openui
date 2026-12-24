/** The examples look the same as with React after every 7 characters that arrive, and at the end. */
import { beforeAll, expect, it } from "vitest";
import { loadIcon } from "../common/react-components/icons";
import { act, chunks, fingerprint, lines, readPage } from "./harness/page";
import { reference } from "./harness/reference";
import { draw, preload, settle, start } from "./harness/vue";

const { header, cases } = reference("streaming");
const programs = new Map(reference("programs").cases.map(({ name, source }) => [name, source]));
start(header.clock);

/** The icons asked for on the way: half a name shows another icon than the whole one. */
const cutNames = cases.flatMap(({ name }) =>
  chunks(programs.get(name)!).flatMap((part) => /"([\w-]+)$/.exec(part)?.[1] ?? []),
);

beforeAll(async () => {
  await preload(cases.map(({ page }) => page));
  await Promise.all([...new Set(cutNames)].map(loadIcon));
}, 60_000);

it("has every example", () => expect(cases).toHaveLength(68));

// Side by side: each waits for the page to be quiet, and none reads another's part of it.
it.concurrent.each(cases)(
  "$name",
  async ({ name, steps, page }) => {
    const source = programs.get(name)!;
    const view = draw("", { streaming: true });
    const drawn: string[] = [];
    const pages: string[] = [];
    for (const part of chunks(source)) {
      view.stream(part, true);
      await settle(2);
      pages.push(readPage(view.host));
      drawn.push(fingerprint(pages.at(-1)!));
    }
    view.stream(source, false);
    await settle();
    const last = readPage(view.host);
    view.close();
    const wrong = drawn.findIndex((print, i) => print !== steps[i]);
    // The recording holds only fingerprints of the steps, so show what was drawn instead.
    expect(wrong < 0 ? "" : `step ${wrong}: ${chunks(source)[wrong]}\n${pages[wrong]}`).toBe("");
    expect(drawn).toHaveLength(steps.length);
    if (last !== page) expect(lines(last)).toEqual(lines(page));
    expect(view.warnings).toEqual([]);
  },
  60_000,
);

it("keeps the focus and what a user changed while the rest arrives", async () => {
  const start = 'root = Col([Slider($n, 0, 9, 1, "Days"), Text("n " + $n), more])\n$n = 3\n';
  const rest = 'more = Col([Slider(2, 0, 5, 1, "People"), Text("The rest of the answer")])';
  const view = draw(start, { streaming: true });
  await settle();
  const slider = view.host.querySelector("input")!;
  slider.focus();
  await act(view.host, { on: "input", input: "7" });
  for (const part of chunks(rest)) {
    view.stream(start + part, true);
    await settle(1);
    expect(document.activeElement).toBe(slider);
  }
  view.stream(start + rest, false);
  await settle();
  expect(view.host.querySelector("input")).toBe(slider);
  expect([slider.value, document.activeElement === slider]).toEqual(["7", true]);
  expect(view.host.textContent).toContain("n 7");
  expect(view.host.textContent).toContain("The rest of the answer");
  view.close();
  expect(view.warnings).toEqual([]);
});
