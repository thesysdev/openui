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
  it("a root rendering <tr> inside the host's <tbody> is a direct child", async () => {
    const tbody = document.createElement("tbody");
    document.createElement("table").append(tbody);
    render(Renderer, {
      target: tbody,
      props: { library, response: 'root = Row("a")', isStreaming: false },
    });
    await settle();
    expect(tbody.firstElementChild?.tagName).toBe("TR");
  });
});
