// react-lang fires onError and onParseResult from effects, after the DOM update.
import { expect, it } from "vitest";
import { renderProgram, settle } from "./fixtures/render.js";

it("calls onError and onParseResult after the DOM shows the render", async () => {
  const seen: string[] = [];
  const dom = () =>
    [...document.querySelectorAll("[data-label]")].map((e) => e.getAttribute("data-label"));
  const view = renderProgram('root = Box("a")', {
    onError: (errors) => seen.push(`onError[${errors.length}] dom=${dom()}`),
    onParseResult: () => seen.push(`onParseResult dom=${dom()}`),
  });
  await settle();
  expect(seen).toEqual(["onError[0] dom=a", "onParseResult dom=a"]);

  seen.length = 0;
  await view.update({ response: 'root = Box("b", [Nope("x")])' });
  await settle();
  // The update's render shows "b" (not "a") when the callbacks run.
  expect(seen).toEqual(["onError[1] dom=b", "onParseResult dom=b"]);
});
