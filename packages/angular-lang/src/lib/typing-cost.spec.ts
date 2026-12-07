import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount } from "../testing/components";
import { OpenUiRenderNodeComponent } from "./render-node.component";

const ROWS = 200;
const program = `$q = ""
root = Stack([Input("q", null, $q), ${Array.from({ length: ROWS }, (_, i) => `Stack([Text("r${i}")])`).join(", ")}])`;

describe("typing in a long reply", () => {
  afterEach(() => TestBed.resetTestingModule());

  // Every store write changes the context revision. A RenderNode that reads it on each write
  // renders its elements again, so typing slows down as the reply grows: only a RenderNode with
  // a failed element to retry may read it.
  it("does not render every element again on a keystroke", async () => {
    const m = await mount(program);
    expect(m.fixture.nativeElement.querySelectorAll("p")).toHaveLength(ROWS);
    const proto = OpenUiRenderNodeComponent.prototype as unknown as {
      refresh(): void;
      render(): void;
    };
    const refresh = vi.spyOn(proto, "refresh");
    const render = vi.spyOn(proto, "render");

    await m.type("q", "hello");
    expect(m.states.at(-1)).toEqual({ $q: "hello" });
    expect(refresh.mock.calls.length + render.mock.calls.length).toBeLessThan(ROWS / 10);
    refresh.mockRestore();
    render.mockRestore();
  });

  it("still updates an eager element reading the store in its template, in an unchanged list", async () => {
    const m = await mount(`$q = ""
root = Stack([Input("q", null, $q), Stack([StoreText("$q")])])`);
    await m.type("q", "Ann");
    expect(m.fixture.nativeElement.querySelector("i").textContent).toBe("Ann");
  });
});
