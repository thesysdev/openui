import { Component, input, Input } from "@angular/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent, type ComponentRenderProps } from "./library";

@Component({
  selector: "test-card",
  template: "",
})
class TestCardComponent {}

@Component({ selector: "test-optional-props", template: "" })
class OptionalPropsComponent {
  @Input() props?: { label: string };
}

describe("angular-lang library wrapper", () => {
  it("registers an Angular component through the public library helpers", () => {
    const Card = defineComponent({
      name: "Card",
      description: "A card container",
      props: z.object({
        title: z.string(),
      }),
      component: TestCardComponent,
    });

    const library = createLibrary({
      components: [Card],
      root: "Card",
    });

    expect(library.root).toBe("Card");
    expect(library.components["Card"]?.component).toBe(TestCardComponent);
    expect(Card.ref).toBe(Card.props);
  });

  it("takes the schema as its only type argument and still rejects a schema the props do not accept", () => {
    @Component({ selector: "test-typed", template: "" })
    class TypedComponent {
      readonly props = input.required<{ title: string }>();
    }
    const props = z.object({ title: z.string() });
    const Any = defineComponent<z.ZodObject>({
      name: "Any",
      description: "",
      props,
      component: TestCardComponent,
    });
    const Typed = defineComponent({
      name: "Typed",
      description: "",
      props,
      component: TypedComponent,
    });
    defineComponent({
      name: "Bad",
      description: "",
      props: z.object({ title: z.number() }),
      // @ts-expect-error a number title does not fit the component's props
      component: TypedComponent,
    });
    expect([Any.name, Typed.name]).toEqual(["Any", "Typed"]);
  });

  it("accepts a component whose props input is optional", () => {
    const def = defineComponent({
      name: "OptionalProps",
      description: "optional props input",
      props: z.object({ label: z.string() }),
      component: OptionalPropsComponent,
    });
    expect(def.component).toBe(OptionalPropsComponent);
  });

  it("ComponentRenderProps takes a props type or its Zod schema", () => {
    const schema = z.object({ title: z.string(), count: z.number().optional() });
    type Props = z.infer<typeof schema>;
    expectTypeOf<ComponentRenderProps<typeof schema>["props"]>().toEqualTypeOf<Props>();
    expectTypeOf<ComponentRenderProps<Props>["props"]>().toEqualTypeOf<Props>();
    expectTypeOf<ComponentRenderProps<{ label: string }>["props"]>().toEqualTypeOf<{
      label: string;
    }>();
    expectTypeOf<ComponentRenderProps["props"]>().toEqualTypeOf<Record<string, unknown>>();
    expectTypeOf<ComponentRenderProps<z.ZodString>["props"]>().toEqualTypeOf<string>();
    // @ts-expect-error a schema's props are its output type, not the schema
    const wrong: ComponentRenderProps<typeof schema>["props"] = schema;
    expect(wrong).toBe(schema);
  });
});
