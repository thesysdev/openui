import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mount, renders } from "../testing/components";

describe("skipping unchanged elements", () => {
  beforeEach(() => renders.clear());
  afterEach(() => TestBed.resetTestingModule());

  it("re-renders only the element a chunk changed", async () => {
    const m = await mount('root = Stack([Text("a"), Text("b', { isStreaming: true });
    await m.set('root = Stack([Text("a"), Text("bc', true);
    await m.set('root = Stack([Text("a"), Text("bcd")])', false);
    expect(renders.get("a")).toBe(1);
    expect(m.text()).toContain("bcd");
  });

  it("keeps instances when a forward reference fills in (index keys)", async () => {
    const m = await mount('root = Stack([a, b])\na = Text("first")', { isStreaming: true });
    const first = m.fixture.nativeElement.querySelector("p");
    await m.set('root = Stack([a, b])\na = Text("first")\nb = Text("second")', false);
    const ps = m.fixture.nativeElement.querySelectorAll("p");
    expect(ps[0]).toBe(first);
    expect(ps[1].textContent).toBe("second");
    expect(renders.get("first")).toBe(1);
  });
});
