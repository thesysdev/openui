import { describe, expect, it } from "vitest";
import { renderProgram } from "./fixtures/render.js";

describe("createStateField", () => {
  it("binds a $variable both ways", async () => {
    const view = renderProgram('root = Box("", [Field("q", $q), Box("is " + $q)])\n$q = "a"');
    await view.type("q", "b");
    expect(view.container.textContent).toContain("is b");
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({ $q: "b" });
  });

  it("writes an unbound field into its form as { value } with no componentType", async () => {
    const view = renderProgram(
      'root = Group("contact", [Field("name"), Probe("Send", @ToAssistant("s"))])',
    );
    await view.type("name", "Ada");
    await view.click("Send");
    const [, event] = view.events()[0]!;
    expect(JSON.parse(JSON.stringify(event))).toMatchObject({
      formName: "contact",
      formState: { contact: { name: { value: "Ada" } } },
    });
  });

  it("writes an unbound field outside a form at page level", async () => {
    const view = renderProgram('root = Box("", [Field("name"), Probe("Send", @ToAssistant("s"))])');
    await view.type("name", "Ada");
    await view.click("Send");
    const [, event] = view.events()[0]!;
    expect(JSON.parse(JSON.stringify(event.formState))).toEqual({ name: { value: "Ada" } });
  });

  it("bind:value on field.value writes a bound $variable", async () => {
    const view = renderProgram('root = Box("", [BoundField("q", $q), Box("is " + $q)])\n$q = "a"');
    const input = view.container.querySelector<HTMLInputElement>('input[name="q"]')!;
    expect(input.value).toBe("a");
    await view.type("q", "b");
    expect(view.container.textContent).toContain("is b");
    expect(view.onStateUpdate).toHaveBeenLastCalledWith({ $q: "b" });
    expect(view.onError.mock.calls.flatMap(([errors]) => errors)).toEqual([]);
  });

  it("bind:value on field.value writes an unbound form field", async () => {
    const view = renderProgram(
      'root = Group("contact", [BoundField("name"), Probe("Send", @ToAssistant("s"))])',
    );
    await view.type("name", "Ada");
    await view.click("Send");
    const [, event] = view.events()[0]!;
    expect(JSON.parse(JSON.stringify(event.formState))).toEqual({
      contact: { name: { value: "Ada" } },
    });
  });

  it("bind:value on field.value works while the program streams", async () => {
    const view = renderProgram('$q = "a"\nroot = Box("", [BoundField("q", $q), Box("is " + $q)', {
      isStreaming: true,
    });
    await view.type("q", "typed");
    expect(view.container.textContent).toContain("is typed");
    await view.update({
      response: '$q = "a"\nroot = Box("", [BoundField("q", $q), Box("is " + $q)])',
      isStreaming: false,
    });
    expect(view.container.textContent).toContain("is typed");
    expect(view.container.querySelector<HTMLInputElement>('input[name="q"]')!.value).toBe("typed");
  });
});
