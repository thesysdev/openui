import { expect, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import { defineAction, type ActionEvent, type RendererProps } from "../index.js";
import { library, render } from "./fixtures.js";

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

it("RendererProps<typeof library> types onAction events by the library's custom actions", () => {
  const copy = defineAction({
    name: "CopyToClipboard",
    description: "Copies text",
    params: z.object({ text: z.string() }),
  });
  const withActions = library.extend({ actions: { add: [copy] } });
  const props: RendererProps<typeof withActions> = {
    response: null,
    library: withActions,
    onAction: (event) => {
      if (event.type === "CopyToClipboard")
        expectTypeOf(event.params).toEqualTypeOf<{ text: string }>();
    },
  };
  expect(props.library).toBe(withActions);
  // Without a type argument, onAction takes an ActionEvent, as before
  expectTypeOf<NonNullable<RendererProps["onAction"]>>().parameter(0).toEqualTypeOf<ActionEvent>();
});
