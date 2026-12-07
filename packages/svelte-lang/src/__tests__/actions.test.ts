import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import { defineAction, type RendererProps } from "../lib/index.js";
import { library } from "./fixtures/library.js";
import { renderProgram } from "./fixtures/render.js";

describe("action plans", () => {
  it("send continue_conversation with the label when there is no action", async () => {
    const view = renderProgram('root = Probe("Go")');
    await view.click("Go");
    expect(view.events()).toEqual([
      [
        "continue_conversation",
        expect.objectContaining({ params: {}, humanFriendlyMessage: "Go" }),
      ],
    ]);
  });
});

describe("custom actions", () => {
  const copy = defineAction({
    name: "CopyToClipboard",
    description: "Copies text",
    params: z.object({ text: z.string() }),
  });
  const withActions = library.extend({ actions: { add: [copy] } });

  it("deliver a call as {type: name, params}", async () => {
    const view = renderProgram('root = Probe("Go", @CopyToClipboard("hi"))', {
      library: withActions,
    });
    await view.click("Go");
    expect(view.events()).toEqual([
      ["CopyToClipboard", expect.objectContaining({ params: { text: "hi" } })],
    ]);
  });

  it("type onAction events from the library's actions", () => {
    const props: RendererProps<typeof withActions> = {
      response: null,
      library: withActions,
      onAction: (event) => {
        if (event.type === "CopyToClipboard")
          expectTypeOf(event.params).toEqualTypeOf<{ text: string }>();
      },
    };
    expect(props.library).toBe(withActions);
  });
});
