import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../lib/index.js";
import { stackSchema, titleSchema } from "./fixtures/flat.schema.js";
import FlatStack from "./fixtures/FlatStack.svelte";
import FlatTitle from "./fixtures/FlatTitle.svelte";
import Heading from "./fixtures/Heading.svelte";
import { renderProgram } from "./fixtures/render.js";

const library = createLibrary({
  root: "Stack",
  components: [
    defineComponent({ name: "Stack", props: stackSchema, description: "s", component: FlatStack }),
    defineComponent({ name: "Title", props: titleSchema, description: "t", component: FlatTitle }),
    // Takes `props`, as every component could before
    defineComponent({
      name: "Heading",
      props: z.object({ text: z.string() }),
      description: "h",
      component: Heading,
    }),
  ],
});

describe("a component that takes the schema's fields from $props()", () => {
  it("renders them, with its defaults, next to a component that takes props", () => {
    const view = renderProgram('root = Stack([Title("one"), Heading("h1")])', { library });
    expect(view.container.querySelector("section")!.innerHTML.replace(/<!--.*?-->/g, "")).toBe(
      '<h1 data-tone="plain">one</h1><h2 class="text">h1</h2>',
    );
  });

  it("follows the stream: destructured fields stay live", async () => {
    const view = renderProgram('root = Stack([Title("one"), Heading("h1")])', {
      library,
      isStreaming: true,
    });
    await view.update({ response: 'root = Stack([Title("one two", "loud"), Heading("h1 h2")])' });
    expect(view.container.querySelector("h1")!.outerHTML).toBe('<h1 data-tone="loud">one two</h1>');
    expect(view.container.querySelector("h2")!.textContent).toBe("h1 h2");
  });
});
