// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library";
import { Renderer } from "../Renderer";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const Text = defineComponent({
  name: "Text",
  description: "",
  props: z.object({ value: z.any() }),
  component: ({ props }) => <p>{String(props.value)}</p>,
});
const Stack = defineComponent({
  name: "Stack",
  description: "",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props, renderNode }) => <>{renderNode(props.children)}</>,
});
const library = createLibrary({ components: [Stack, Text], root: "Stack" });
const program = 'root = Stack([t])\nq = Query("getData", {}, {n: 0})\nt = Text("n=" + q.n)';
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

it("an inline toolProvider fetches once across re-renders after the message finishes", async () => {
  const getData = vi.fn(async () => ({ n: 1 }));
  const el = document.createElement("div");
  const root = createRoot(el);
  const render = () =>
    act(() =>
      root.render(<Renderer library={library} response={program} toolProvider={{ getData }} />),
    );
  render();
  await flush();
  expect(el.textContent).toBe("n=1");
  for (let i = 0; i < 5; i++) {
    render();
    await flush();
  }
  expect(getData).toHaveBeenCalledTimes(1);
  expect(el.textContent).toBe("n=1");
  act(() => root.unmount());
});

it("a class instance toolProvider's methods are tools", async () => {
  class Tools {
    async getData() {
      return { n: 2 };
    }
  }
  const el = document.createElement("div");
  const root = createRoot(el);
  act(() =>
    root.render(
      <Renderer library={library} response={program} toolProvider={new Tools() as never} />,
    ),
  );
  await flush();
  expect(el.textContent).toBe("n=2");
  act(() => root.unmount());
});
