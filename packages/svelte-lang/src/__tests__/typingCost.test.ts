import { describe, expect, it, vi } from "vitest";
import { RendererRuntimeBinding } from "../lib/runtime.svelte.js";
import { renderProgram, settle } from "./fixtures/render.js";

const ROWS = 200;
const program = `root = Box("", [Field("q", $q), ${Array.from({ length: ROWS }, (_, i) => `Box("r${i}")`).join(", ")}])\n$q = ""`;

describe("typing in a long reply", () => {
  // Every store write bumps the epoch. An element that reads it on each write does work per
  // element per keystroke, so typing slows down as the reply grows: only an element with an
  // error to clear or a failure to retry may read it.
  it("does not read the epoch in every element on a keystroke", async () => {
    const epoch = vi.spyOn(RendererRuntimeBinding.prototype, "epoch", "get");
    const view = renderProgram(program);
    await settle();
    expect(view.container.querySelectorAll("[data-label^=r]")).toHaveLength(ROWS);

    epoch.mockClear();
    await view.type("q", "hello");
    expect(view.onStateUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ $q: "hello" }));
    expect(epoch.mock.calls.length).toBeLessThan(ROWS / 10);
    epoch.mockRestore();
  });
});
