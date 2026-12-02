import { expect, it } from "vitest";
import { render } from "./fixtures.js";

it("sends the label without an action", async () => {
  const view = render('root = Stack([Btn("Hi")])');
  await view.click("Hi");
  expect(view.events).toEqual([
    {
      type: "continue_conversation",
      params: {},
      humanFriendlyMessage: "Hi",
      formState: {},
      formName: undefined,
    },
  ]);
});
