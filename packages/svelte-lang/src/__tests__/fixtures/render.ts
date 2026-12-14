import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { flushSync, tick } from "svelte";
import { afterEach, vi, type Mock } from "vitest";
import Renderer from "../../lib/Renderer.svelte";
import type { RendererProps } from "../../lib/index.js";
import { library } from "./library.js";
import { probes } from "./probes.js";

afterEach(() => cleanup());

/** A rendered program: the testing-library view, the callback spies and helpers. */
export type RenderedProgram = ReturnType<typeof render<typeof Renderer>> & {
  onAction: Mock;
  onStateUpdate: Mock;
  onError: Mock;
  onParseResult: Mock;
  update(next: Partial<RendererProps>): Promise<void>;
  click(label: string): Promise<void>;
  type(name: string, value: string): Promise<void>;
  events(): [string, any][];
};

/** Renders a program with spies for every callback; `update` changes props and flushes. */
export function renderProgram(
  response: string | null,
  props: Partial<RendererProps> = {},
): RenderedProgram {
  probes.reset();
  const spies = {
    onAction: vi.fn(),
    onStateUpdate: vi.fn(),
    onError: vi.fn(),
    onParseResult: vi.fn(),
  };
  const view = render(Renderer, { props: { library, response, ...spies, ...props } });
  flushSync();
  return {
    ...view,
    ...spies,
    async update(next: Partial<RendererProps>) {
      await view.rerender(next);
      flushSync();
    },
    async click(label: string) {
      await fireEvent.click(view.getByText(label, { selector: "button" }));
      await settle();
    },
    async type(name: string, value: string) {
      await fireEvent.input(view.container.querySelector(`input[name="${name}"]`)!, {
        target: { value },
      });
      await settle();
    },
    /** onAction events as [type, payload]. */
    events: () => spies.onAction.mock.calls.map(([e]) => [e.type, e]),
  };
}

/** Lets promises (tools, mutations) and effects settle. */
export async function settle() {
  for (let i = 0; i < 5; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await tick();
  }
}
