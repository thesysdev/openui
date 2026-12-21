// ComponentRenderProps takes the props type or the component's Zod schema.
import { expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import type { ComponentRenderProps, RenderNodeResult } from "../library.js";

const Schema = z.object({ name: z.string(), count: z.number().optional() });

it("types props from a Zod schema", () => {
  expectTypeOf<ComponentRenderProps<typeof Schema>["props"]>().toEqualTypeOf<
    z.infer<typeof Schema>
  >();
  expectTypeOf<ComponentRenderProps<typeof Schema>>().toEqualTypeOf<
    ComponentRenderProps<z.infer<typeof Schema>>
  >();
  expectTypeOf<
    ComponentRenderProps<typeof Schema>["renderNode"]
  >().returns.toEqualTypeOf<RenderNodeResult>();
});

it("still takes a props type, or none", () => {
  expectTypeOf<ComponentRenderProps<{ a: string }>["props"]>().toEqualTypeOf<{ a: string }>();
  expectTypeOf<ComponentRenderProps["props"]>().toEqualTypeOf<Record<string, unknown>>();
});

it("rejects props that do not match the schema", () => {
  const wrong: ComponentRenderProps<typeof Schema> = {
    // @ts-expect-error count is a number
    props: { name: "a", count: "1" },
    renderNode: () => null,
  };
  // @ts-expect-error name is required by the schema
  const missing: ComponentRenderProps<typeof Schema>["props"] = { count: 1 };
  void wrong;
  void missing;
});
