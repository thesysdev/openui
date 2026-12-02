import { describe, expect, it } from "vitest";
import { renderProgram, settle } from "./fixtures/render.js";

describe("one Renderer reused for another message", () => {
  it.each([[{}], [undefined]])(
    "a new initialState (%o) replaces the previous message's form state",
    async (next) => {
      const view = renderProgram('root = Group("f", [Field("q"), Probe("Send")])', {
        initialState: { f: { q: { value: "saved" } } },
      });
      await settle();
      await view.type("q", "secret");
      await view.update({
        response: 'root = Group("g", [Field("r"), Probe("Send")])',
        initialState: next,
      });
      await settle();
      await view.click("Send");
      expect(JSON.stringify(view.events())).not.toContain("secret");
    },
  );
});
