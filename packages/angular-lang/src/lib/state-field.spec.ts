import { isWritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { afterEach, describe, expect, it } from "vitest";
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

it("an inject helper called outside an injection context names itself (development)", () => {
  expect(() => injectStateField(() => ({ name: "q" }))).toThrow(/NG0203: injectStateField\(\)/);
});
