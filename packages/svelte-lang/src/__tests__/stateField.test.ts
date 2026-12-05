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
});
