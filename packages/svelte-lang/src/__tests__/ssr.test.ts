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
});
