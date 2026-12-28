/** What a form tells the app, and what its fields hold, are the same as with React. */
import { beforeAll, expect, it } from "vitest";
import { act, readFields } from "./harness/page";
import { reference } from "./harness/reference";
import { draw, preload, settle, start } from "./harness/vue";

const { header, cases } = reference("forms");
const clock = start(header.clock);
beforeAll(() => preload([]), 60_000);

it.each(cases)("$name", async ({ source, streaming, steps, after }) => {
  clock.set(header.clock);
  const view = draw(source, { streaming });
  await settle();
  const seen = [{ fields: readFields(view.host), events: view.events.splice(0) }];
  for (const step of steps) {
    if ("wait" in step) clock.set(clock.now() + step.wait);
    else if ("program" in step) view.stream(step.program, step.streaming ?? false);
    else await act(view.host, step, clock);
    await settle();
    seen.push({ fields: readFields(view.host), events: view.events.splice(0) });
  }
  view.close();
  for (const [i, wanted] of after.entries())
    expect(seen[i], i ? JSON.stringify(steps[i - 1]) : "at first").toEqual(wanted);
  expect(view.warnings).toEqual([]);
});
