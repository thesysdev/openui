// @vitest-environment node
import { render } from "svelte/server";
import { describe, expect, it, vi } from "vitest";
import Renderer from "../lib/Renderer.svelte";
import { library } from "./fixtures/library.js";

describe("server rendering", () => {
  it("renders the program's HTML", () => {
    const { body } = render(Renderer, {
      props: { library, response: 'root = Box("", [Box("hello"), Probe("Go")])' },
    });
    expect(body).toContain("hello");
    expect(body).toContain("<button");
  });

  it("renders nothing without a response, and calls no client callbacks", () => {
    const onAction = vi.fn();
    const onStateUpdate = vi.fn();
    const { body } = render(Renderer, {
      props: { library, response: null, onAction, onStateUpdate },
    });
    expect(body.replace(/<!--[^]*?-->/g, "")).toBe("");
    expect(onAction).not.toHaveBeenCalled();
    expect(onStateUpdate).not.toHaveBeenCalled();
  });

  // Svelte runs error boundaries on the server only when render() gets transformError (5.53)
  const failing = 'root = Box("", [Box("hello"), Thrower("x", true)])';

  it("a component that throws fails the whole server render without transformError", () => {
    expect(() => render(Renderer, { props: { library, response: failing } }).body).toThrow("boom");
  });

  it("with transformError, the element boundary drops the failed element and renders the rest", () => {
    const { body } = render(Renderer, {
      props: { library, response: failing },
      transformError: (error) => ({ message: String(error) }),
    });
    expect(body).toContain(">hello<");
    expect(body).not.toContain("<span>");
  });
});
