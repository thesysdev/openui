// react-lang hooks/useStateField.ts over lang-core resolveStateField.
import { expect, it } from "vitest";
import { render } from "./fixtures.js";

it("writes a bound $variable and re-renders its readers", async () => {
  const view = render('$q = ""\nroot = Stack([Field("q", $q), Text("Query: " + $q)])');
  await view.type("q", "abc");
  expect(view.texts()).toEqual(["Query: abc"]);
  expect(view.states.at(-1)).toEqual({ $q: "abc" });
});

it("writes an unbound field as { value, componentType: undefined }", async () => {
  const view = render('root = Stack([Field("email")])');
  await view.type("email", "a@b.c");
  expect(view.states.at(-1)).toEqual({ email: { value: "a@b.c", componentType: undefined } });
  expect((view.wrapper.find("input").element as HTMLInputElement).value).toBe("a@b.c");
});
