// Type test (vue-tsc, run by `ci`): props typed `RendererProps<typeof library>`, for a library
// with custom actions, pass to Renderer, Renderer.Root and RendererRoot in a render function.
import { h } from "vue";
import { z } from "zod/v4";
import { defineAction, Renderer, RendererRoot, type RendererProps } from "../index.js";
import { library } from "./fixtures.js";

const copy = defineAction({
  name: "Copy",
  description: "Copies text",
  params: z.object({ text: z.string() }),
});
const withActions = library.extend({ actions: { add: [copy] } });

const props: RendererProps<typeof withActions> = {
  response: null,
  library: withActions,
  onAction: (e) => (e.type === "Copy" ? e.params.text : e.type),
};
const plain: RendererProps<typeof library> = { response: null, library };

void [h(Renderer, props), h(Renderer.Root, props), h(RendererRoot, props), h(Renderer, plain)];
void h(Renderer, { response: null, library: withActions });
// @ts-expect-error the handler does not take an action event
void h(Renderer, { ...plain, onAction: (n: number) => n });
// @ts-expect-error the handler does not take an action event
void h(RendererRoot, { ...plain, onAction: (n: number) => n });
