/** The page, and what the app is told, are the same as with React after everything a user does. */
import { beforeAll, expect, it } from "vitest";
import { act, idNames, lines, readAll } from "./harness/page";
import { reference } from "./harness/reference";
import { draw, preload, settle, start } from "./harness/vue";

const { header, cases } = reference("interactions");
const clock = start(header.clock);

beforeAll(() => preload(cases.flatMap(({ after }) => after.map(({ page }) => page))), 60_000);

it("has every recorded interaction", () => expect(cases).toHaveLength(53));

it.each(cases)("$name", async ({ source, clipboard, layout, steps, after }) => {
  clock.set(header.clock);
  clock.clipboard(clipboard);
  clock.layout(layout);
  const view = draw(source);
  await settle();
  const rename = idNames();
  const seen = [{ page: readAll(view.host, rename), events: view.events.splice(0) }];
  for (const step of steps) {
    if ("wait" in step) clock.set(clock.now() + step.wait);
    else await act(view.host, step, clock);
    await settle();
    seen.push({ page: readAll(view.host, rename), events: view.events.splice(0) });
  }
  view.close();
  clock.layout(false);
  for (const [i, { page, events }] of after.entries()) {
    const doing = i ? JSON.stringify(steps[i - 1]) : "at first";
    if (seen[i].page !== page) expect(lines(seen[i].page), doing).toEqual(lines(page));
    expect(seen[i].events, doing).toEqual(events);
  }
  expect(view.warnings).toEqual([]);
});
