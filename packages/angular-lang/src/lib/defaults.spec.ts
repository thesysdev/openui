import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it } from "vitest";
import { mount } from "../testing/components";

const program = '$name = "Ada"\nroot = Stack([Input("name", null, $name), Text("Hi " + $name)])';

describe("streaming completion and declared defaults", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("replaces a half-streamed default when the full declaration arrives, without stateUpdate", async () => {
    const m = await mount('$name = "Ad', { isStreaming: true });
    expect(m.fixture.componentInstance.context.store.get("$name")).toBe("Ad");
    await m.set(program, true);
    await m.set(program, false);
    expect(m.fixture.componentInstance.context.store.get("$name")).toBe("Ada");
    expect(m.text()).toContain("Hi Ada");
    expect(m.states).toEqual([]);
  });

  it("never overwrites a user edit", async () => {
    const m = await mount(program);
    await m.type("name", "Bob");
    expect(m.states.at(-1)).toEqual({ $name: "Bob" });
    await m.set(program.replace('"Ada"', '"Eve"'));
    expect(m.text()).toContain("Hi Bob");
  });

  it("splits initialState into binding defaults and form state", async () => {
    TestBed.resetTestingModule();
    const m = await mount("");
    m.fixture.componentRef.setInput("initialState", {
      $name: "Zed",
      contact: { email: { value: "z@x.io" } },
    });
    await m.set(program);
    const store = m.fixture.componentInstance.context.store;
    expect(store.get("$name")).toBe("Zed");
    expect(store.get("contact")).toEqual({ email: { value: "z@x.io" } });
  });
});
