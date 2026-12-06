import { describe, expect, it } from "vitest";
import { probes } from "./fixtures/probes.js";
import { renderProgram } from "./fixtures/render.js";

describe("streaming", () => {
  it("does not re-render or remount unchanged elements as text is appended", async () => {
    const text = 'root = Box("root", [a, b])\na = Box("a")\nb = Box("b")\nc = Box("c")';
    const view = renderProgram(text.slice(0, 40), { isStreaming: true });
    for (let end = 41; end <= text.length; end++)
      await view.update({ response: text.slice(0, end) });
    await view.update({ isStreaming: false });
    expect(view.container.textContent).toBe("rootab");
    expect(probes.unmounts).toBe(0);
    expect(probes.renders["a"]).toBe(1);
    expect(probes.renders["b"]).toBe(1);
  });
});
