import { isWritableSignal } from "@angular/core";
import { SIGNAL, type SignalNode } from "@angular/core/primitives/signals";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, settle } from "../testing/components";
import { injectStateField, type InjectedStateField } from "./context";

describe("state fields (injectStateField) on static elements (B1)", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("validates and submits a static Input inside a Form", async () => {
    const m = await mount(
      `root = Stack([form])
form = Form("contact", [Button("Send", @ToAssistant("Send"))], [Input("name", {required: true})])`,
    );
    const input: HTMLInputElement = m.fixture.nativeElement.querySelector("input");
    await m.press("Send");
    expect(m.events).toEqual([]);
    expect(m.fixture.nativeElement.querySelector(".error").textContent).not.toBe("");
    await m.type("name", "Ada");
    expect(m.fixture.nativeElement.querySelector("input")).toBe(input);
    expect(input.value).toBe("Ada");
    await m.press("Send");
    expect(m.events).toEqual([
      {
        type: "continue_conversation",
        params: {},
        humanFriendlyMessage: "Send",
        formName: "contact",
        formState: { contact: { name: { value: "Ada" } } },
      },
    ]);
  });

  it("binds a reactive prop both ways and keeps a page-level field outside a form", async () => {
    const m = await mount(
      `$q = ""
root = Stack([Input("q", null, $q), Input("note"), Text("You: " + $q), Button("Fill", @Set($q, "z"))])`,
    );
    await m.type("q", "ab");
    expect(m.text()).toContain("You: ab");
    await m.type("note", "rush");
    await m.press("Fill");
    const input: HTMLInputElement = m.fixture.nativeElement.querySelector('input[name="q"]');
    expect(input.value).toBe("z");
    expect(m.fixture.componentInstance.context.store.getSnapshot()).toEqual({
      $q: "z",
      note: { value: "rush" },
    });
  });

  it("keeps fields mounted while a streamed form name grows (form name is a signal)", async () => {
    const program = (name: string) =>
      `root = Stack([Form("${name}", [Button("Send", @ToAssistant("s"))], [Input("a")])])`;
    const m = await mount(program("con"), { isStreaming: true });
    const input = m.fixture.nativeElement.querySelector("input");
    await m.set(program("contact"), false);
    expect(m.fixture.nativeElement.querySelector("input")).toBe(input);
    await m.type("a", "x");
    expect(m.fixture.componentInstance.context.store.get("contact")).toEqual({ a: { value: "x" } });
  });
});

describe("the field's value signal bound two-way ([(value)])", () => {
  afterEach(() => TestBed.resetTestingModule());

  it("writes a bound $variable", async () => {
    const m = await mount(`$q = "hi"
root = Stack([BoundInput("q", $q), Text("You: " + $q)])`);
    const input: HTMLInputElement = m.fixture.nativeElement.querySelector('input[name="q"]');
    expect(input.value).toBe("hi");
    await m.type("q", "there");
    expect(m.text()).toContain("You: there");
    expect(m.states.at(-1)).toEqual({ $q: "there" });
  });

  it("writes an unbound form field", async () => {
    const m = await mount(`root = Stack([BoundInput("note")])`);
    const el = m.fixture.debugElement.query(By.css("t-bound-input"));
    expect((el.componentInstance as { field: InjectedStateField<string> }).field.isReactive()).toBe(
      false,
    );
    await m.type("note", "rush");
    expect(m.fixture.componentInstance.context.store.getSnapshot()).toEqual({
      note: { value: "rush" },
    });
  });

  it("registers a bound field in its form and submits its state", async () => {
    const m = await mount(
      `root = Stack([Form("contact", [Button("Send", @ToAssistant("Send"))], [BoundInput("email")])])`,
    );
    await m.type("email", "ada@example.com");
    await m.press("Send");
    expect(m.events).toEqual([
      {
        type: "continue_conversation",
        params: {},
        humanFriendlyMessage: "Send",
        formName: "contact",
        formState: { contact: { email: { value: "ada@example.com" } } },
      },
    ]);
  });

  it("follows a streamed name: the signal reads and writes the field the props name now", async () => {
    const m = await mount(`root = Stack([BoundInput("no")])`, { isStreaming: true });
    await m.set(`root = Stack([BoundInput("note")])`);
    expect(m.fixture.nativeElement.querySelector('input[name="note"]')).not.toBeNull();
    await m.type("note", "x");
    expect(m.fixture.componentInstance.context.store.getSnapshot()).toEqual({
      note: { value: "x" },
    });
  });

  it("is a writable signal: set, update and asReadonly go through the store", async () => {
    const m = await mount(`$q = "a"
root = Stack([BoundInput("q", $q), Text("You: " + $q)])`);
    const el = m.fixture.debugElement.query(By.css("t-bound-input"));
    const field = (el.componentInstance as { field: InjectedStateField<string> }).field;
    expect(isWritableSignal(field.value)).toBe(true);
    expect(field.name()).toBe("q");
    expect(field.isReactive()).toBe(true);
    field.value.update((v) => v + "b");
    await settle(m.fixture);
    expect(m.text()).toContain("You: ab");
    const readonly = field.value.asReadonly();
    expect(isWritableSignal(readonly)).toBe(false);
    field.value.set("c");
    await settle(m.fixture);
    expect(readonly()).toBe("c");
    expect(m.states.at(-1)).toEqual({ $q: "c" });
  });

  it("writes while the program streams, and keeps the value when it completes", async () => {
    const m = await mount(
      `$q = "hi"
root = Stack([BoundInput("q", $q), Text("You: " + $q)`,
      { isStreaming: true },
    );
    await m.type("q", "typed");
    expect(m.text()).toContain("You: typed");
    await m.set(`$q = "hi"
root = Stack([BoundInput("q", $q), Text("You: " + $q)])`);
    expect(m.text()).toContain("You: typed");
    const input: HTMLInputElement = m.fixture.nativeElement.querySelector('input[name="q"]');
    expect(input.value).toBe("typed");
  });
});

describe("the field's value is a real signal over the store", () => {
  afterEach(() => TestBed.resetTestingModule());

  const fieldOf = (m: Awaited<ReturnType<typeof mount>>) =>
    (
      m.fixture.debugElement.query(By.css("t-bound-input")).componentInstance as {
        field: InjectedStateField<string>;
      }
    ).field;

  it("is a linkedSignal, not a computed with set attached", async () => {
    const m = await mount(`root = Stack([BoundInput("note")])`);
    const node = (fieldOf(m).value as unknown as { [SIGNAL]: SignalNode<unknown> })[SIGNAL];
    expect(node.kind).toBe("linkedSignal");
  });

  it("writes the store once per user write, bound and unbound, as react-lang's onStateUpdate", async () => {
    const m = await mount(`$q = "a"
root = Stack([BoundInput("q", $q), Form("f", [Button("Send", @ToAssistant("Send"))], [BoundInput("email")])])`);
    const set = vi.spyOn(m.fixture.componentInstance.context.store, "set");
    const before = m.states.length;
    await m.type("q", "ab");
    await m.type("email", "x@y");
    expect(set).toHaveBeenCalledTimes(2);
    // lang-core's payloads, as react-lang's useStateField gets them: a form field's write reports
    // once from setFieldValue and once from the store listener (one store write).
    expect(m.states.slice(before)).toEqual([
      { $q: "ab" },
      { $q: "ab", f: { email: { value: "x@y" } } },
      { $q: "ab", f: { email: { value: "x@y" } } },
    ]);
  });

  it("follows a store write made elsewhere, without writing back", async () => {
    const m = await mount(`$q = "a"
root = Stack([BoundInput("q", $q), Button("Fill", @Set($q, "z"))])`);
    const field = fieldOf(m);
    await m.type("q", "typed");
    const set = vi.spyOn(m.fixture.componentInstance.context.store, "set");
    await m.press("Fill");
    expect(field.value()).toBe("z");
    expect(set).toHaveBeenCalledTimes(1);
    const input: HTMLInputElement = m.fixture.nativeElement.querySelector('input[name="q"]');
    expect(input.value).toBe("z");
    m.fixture.componentInstance.context.store.set("$q", "w");
    await settle(m.fixture);
    expect(field.value()).toBe("w");
    expect(input.value).toBe("w");
    expect(set).toHaveBeenCalledTimes(2);
  });

  it("set and update write once and read back what the store holds", async () => {
    const m = await mount(
      `root = Stack([Form("f", [Button("Send", @ToAssistant("Send"))], [BoundInput("n")])])`,
    );
    const field = fieldOf(m);
    const set = vi.spyOn(m.fixture.componentInstance.context.store, "set");
    field.value.set("a");
    expect(field.value()).toBe("a");
    field.value.update((v) => v + "b");
    expect(field.value()).toBe("ab");
    expect(set).toHaveBeenCalledTimes(2);
    await settle(m.fixture);
    expect(set).toHaveBeenCalledTimes(2);
    await m.press("Send");
    expect(m.events.at(-1)?.formState).toEqual({ f: { n: { value: "ab" } } });
  });

  it("typed into while a form streams and after it completes", async () => {
    const program = `root = Stack([Form("f", [Button("Send", @ToAssistant("Send"))], [BoundInput("n")])])`;
    const m = await mount(program.slice(0, -2), { isStreaming: true });
    await m.type("n", "early");
    expect(fieldOf(m).value()).toBe("early");
    await m.set(program, false);
    expect(fieldOf(m).value()).toBe("early");
    await m.type("n", "late");
    await m.press("Send");
    expect(m.events.at(-1)?.formState).toEqual({ f: { n: { value: "late" } } });
  });
});

it("an inject helper called outside an injection context names itself (development)", () => {
  expect(() => injectStateField(() => ({ name: "q" }))).toThrow(/NG0203: injectStateField\(\)/);
});
