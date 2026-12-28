import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "../library";
import { createParser } from "../parser";
import { steps } from "../parser/builtins";

const Dummy = null as any;

describe("restricted action slots", () => {
  const Button = defineComponent({
    name: "Button",
    props: z.object({
      label: z.string(),
      action: z.union([steps.ToAssistant.ref]).optional(),
    }),
    description: "A button",
    component: Dummy,
  });
  const Card = defineComponent({
    name: "Card",
    props: z.object({ children: z.array(Button.ref) }),
    description: "A card",
    component: Dummy,
  });
  const lib = createLibrary({ components: [Card, Button], root: "Card" });
  const schema = lib.toJSONSchema();

  it("reports a step outside the slot's union and drops it from the plan", () => {
    const parsed = createParser(schema, "Card").parse(
      'root = Card([b])\nb = Button("Go", @OpenUrl("https://x"))',
    );
    expect(parsed.meta.errors.map((e) => e.code)).toEqual(["step-not-allowed"]);
    expect(JSON.stringify(parsed.root)).not.toContain("OpenUrl");

    // Inside Action([...]) only the disallowed step is dropped
    const list = createParser(schema, "Card").parse(
      'root = Card([b])\nb = Button("Go", Action([@OpenUrl("https://x"), @ToAssistant("Hi")]))',
    );
    expect(list.meta.errors.map((e) => e.code)).toEqual(["step-not-allowed"]);
    expect(JSON.stringify(list.root)).toContain("ToAssistant");
    expect(JSON.stringify(list.root)).not.toContain("OpenUrl");
  });

  it("reports a disallowed step reached through a variable, ternary or member access", () => {
    const viaVar = createParser(schema, "Card").parse(
      'root = Card([b])\na = @OpenUrl("https://x")\nb = Button("Go", a)',
    );
    expect(viaVar.meta.errors.map((e) => e.code)).toEqual(["step-not-allowed"]);
    expect(JSON.stringify(viaVar.root)).not.toContain("OpenUrl");

    const viaTernary = createParser(schema, "Card").parse(
      'root = Card([b])\nb = Button("Go", true ? @OpenUrl("https://x") : null)',
    );
    expect(viaTernary.meta.errors.map((e) => e.code)).toEqual(["step-not-allowed"]);
    expect(JSON.stringify(viaTernary.root)).not.toContain("OpenUrl");

    const viaMember = createParser(schema, "Card").parse(
      'root = Card([b])\no = {s: @OpenUrl("https://x")}\nb = Button("Go", o.s)',
    );
    expect(viaMember.meta.errors.map((e) => e.code)).toEqual(["step-not-allowed"]);
    expect(JSON.stringify(viaMember.root)).not.toContain("OpenUrl");
  });
});
