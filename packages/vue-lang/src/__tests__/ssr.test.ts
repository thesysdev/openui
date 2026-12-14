import { expect, it, vi } from "vitest";
import { createSSRApp } from "vue";
import { renderToString } from "vue/server-renderer";
import { Renderer } from "../Renderer.js";
import { library } from "./fixtures.js";

it("server rendering calls onParseResult and onError, as 0.4 did", async () => {
  const onParseResult = vi.fn();
  const onError = vi.fn();
  const html = await renderToString(
    createSSRApp(Renderer, {
      library,
      response: 'root = Stack([Text("hi"), Nope("x")])',
      isStreaming: false,
      onParseResult,
      onError,
    }),
  );
  expect(html).toContain("hi");
  expect(onParseResult).toHaveBeenCalledTimes(1);
  expect(onParseResult.mock.lastCall?.[0]?.root?.typeName).toBe("Stack");
  expect(onError).toHaveBeenCalledTimes(1);
  expect(onError.mock.lastCall?.[0].map((e: { code: string }) => e.code)).toContain(
    "unknown-component",
  );
});
