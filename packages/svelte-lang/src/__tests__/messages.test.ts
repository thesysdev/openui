import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import InlineInitialState from "./fixtures/InlineInitialState.svelte";
import { renderProgram, settle } from "./fixtures/render.js";

const PROGRAM = 'root = Group("f", [LegacyField("q")])';
const input = (container: HTMLElement) =>
  container.querySelector('input[name="q"]') as HTMLInputElement;

// As react-lang: a new initialState adds or overwrites state, it never clears forms.
describe("a new initialState keeps the form state", () => {
  async function typedInline() {
    cleanup();
    const onStateUpdate = vi.fn();
    const view = render(InlineInitialState, {
      props: { response: PROGRAM, isStreaming: false, onStateUpdate },
    });
    flushSync();
    await settle();
    await fireEvent.input(input(view.container), { target: { value: "abc" } });
    await fireEvent.blur(input(view.container));
    await settle();
    expect(onStateUpdate).toHaveBeenLastCalledWith({
      f: { q: expect.objectContaining({ value: "abc" }) },
    });
    onStateUpdate.mockClear();
    return { view, onStateUpdate };
  }

  it("an inline `initialState={saved ?? {}}` survives an isStreaming flip", async () => {
    const { view, onStateUpdate } = await typedInline();
    await view.rerender({ isStreaming: true });
    flushSync();
    await settle();
    await view.rerender({ isStreaming: false });
    flushSync();
    await settle();
    expect(input(view.container).value).toBe("abc");
    expect(JSON.stringify(onStateUpdate.mock.calls)).not.toContain('"q":{"value":""');
  });

  it("an inline `initialState={saved ?? {}}` survives a response chunk", async () => {
    const { view } = await typedInline();
    await view.rerender({ response: PROGRAM + '\nextra = Box("e")' });
    flushSync();
    await settle();
    expect(input(view.container).value).toBe("abc");
  });

  it("the same state given again after an empty step is still shown", async () => {
    const saved = { f: { q: { value: "saved", componentType: "LegacyField" } } };
    const view = renderProgram(PROGRAM, { initialState: saved });
    await settle();
    expect(input(view.container).value).toBe("saved");
    await view.update({ response: null, initialState: undefined });
    await settle();
    await view.update({ response: PROGRAM, initialState: { ...saved } });
    await settle();
    expect(input(view.container).value).toBe("saved");
  });
});
