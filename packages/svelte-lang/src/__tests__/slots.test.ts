import { render } from "@testing-library/svelte";
import { describe, expect, it } from "vitest";
import Renderer from "../lib/Renderer.svelte";
import { library } from "./fixtures/library.js";
import { settle } from "./fixtures/render.js";
import Slots from "./fixtures/Slots.svelte";

describe("Renderer slots", () => {
  it("hide content and show the error slot while a query fails, and retry it", async () => {
    let fail = true;
    const fetch = async () => {
      if (fail) throw new Error("down");
      return { v: "live" };
    };
    const view = render(Slots, {
      props: {
        response: 'root = Box(data.v)\ndata = Query("fetch", {}, {v: "fallback"})',
        toolProvider: { fetch },
      },
    });
    await settle();
    expect(view.getByText("fallback").closest("[hidden]")).not.toBeNull();
    expect(view.getByText("Query failed")).toBeTruthy();

    fail = false;
    view.getByText("Retry").click();
    await settle();
    expect(view.getByText("live").closest("[hidden]")).toBeNull();
    expect(view.queryByText("Query failed")).toBeNull();
  });
});

describe("default content markup", () => {
  it("anchors the spinner to a positioned wrapper, as react-lang does", async () => {
    const view = render(Renderer, {
      props: {
        library,
        response: 'root = Box(data.v)\ndata = Query("fetch", {}, {v: "fallback"})',
        toolProvider: { fetch: () => new Promise(() => {}) },
        isStreaming: false,
      },
    });
    await settle();
    const spinner = view.getByRole("status");
    const wrapper = spinner.parentElement!;
    expect(wrapper.style.position).toBe("relative");
    expect(wrapper.getAttribute("aria-busy")).toBe("true");
    expect(wrapper.contains(view.getByText("fallback"))).toBe(true);
  });
});
