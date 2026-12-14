import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, ProbeComponent } from "../testing/components";

describe("mounting components", () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  // A first instance is created in place in the container (so SSR hydration can claim it), so
  // its ngOnInit sees a connected host. Retries after a render error still render detached, so DOM work
  // belongs in afterNextRender.
  it("inserts rendered instances into the document and sets only the inputs a component declares", async () => {
    const log = vi.spyOn(console, "error");
    const m = await mount('root = Stack([Probe("a")])');
    document.body.appendChild(m.fixture.nativeElement);
    await m.set('root = Stack([Text("x"), Probe("b")])');
    expect(ProbeComponent.last?.connectedOnInit).toBe(true);
    expect(ProbeComponent.last?.connected).toBe(true);
    expect(log.mock.calls.filter(([text]) => String(text).includes("NG0303"))).toEqual([]);
    m.fixture.nativeElement.remove();
  });

  it("gives components one live evaluation context with the library's functions", async () => {
    const m = await mount('root = Stack([Probe("a")])');
    const context = m.fixture.componentInstance.context;
    expect(ProbeComponent.last?.evaluationContext).toBe(context.evaluationContext);
    expect(Object.keys(context.evaluationContext.functions ?? {})).toEqual(["Shout"]);
  });

  it("persists a default value once streaming ends (injectSetDefaultValue)", async () => {
    const program = 'root = Stack([Probe("note", "draft")])';
    const m = await mount(program, { isStreaming: true });
    const store = m.fixture.componentInstance.context.store;
    expect(store.get("note")).toBeUndefined();
    await m.set(program, false);
    expect(store.get("note")).toEqual({ value: "draft", componentType: undefined });
  });
});
