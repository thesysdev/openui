import { describe, expect, it } from "vitest";
import { renderProgram } from "./fixtures/render.js";

const input = (view: { container: HTMLElement }) =>
  view.container.querySelector("input") as HTMLInputElement;

describe("declared defaults", () => {
  it("replaces a default read from a half-written declaration", async () => {
    const view = renderProgram('root = Field("q", $q)\n$q = "hel', { isStreaming: true });
    expect(input(view).value).toBe("hel");
    await view.update({ response: 'root = Field("q", $q)\n$q = "hello"', isStreaming: false });
    expect(input(view).value).toBe("hello");
  });

  it("never overwrites a user edit", async () => {
    const view = renderProgram('root = Field("q", $q)\n$q = "a"', { isStreaming: false });
    await view.type("q", "typed");
    await view.update({ response: 'root = Field("q", $q)\n$q = "b"' });
    expect(input(view).value).toBe("typed");
  });

  it("does not fire onStateUpdate for defaults or hydration", async () => {
    const view = renderProgram('root = Field("q", $q)\n$q = "a"', {
      initialState: { $q: "saved", form: { f: { value: 1 } } },
    });
    expect(input(view).value).toBe("saved");
    expect(view.onStateUpdate).not.toHaveBeenCalled();
    await view.type("q", "x");
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({ $q: "x", form: { f: { value: 1 } } });
  });
});
