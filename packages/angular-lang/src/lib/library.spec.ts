import { Component, input, Input } from "@angular/core";
import { describe, expect, it } from "vitest";
import { z } from "zod/v4";
import { createLibrary, defineComponent } from "./library";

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
});
