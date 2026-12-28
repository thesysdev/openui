import type { DefinedComponent as Definition } from "@openuidev/lang-core";
import {
  componentRenderProps,
  defineComponent,
  type ComponentRenderProps,
  type DefinedComponent,
} from "@openuidev/vue-lang";
import { defineComponent as defineView, type VNodeChild } from "vue";
import type { $ZodObject } from "zod/v4/core";

/**
 * A component of the library: its definition, and a Vue `setup` that draws it. Read `p.props` in
 * the function `setup` returns, never in `setup` itself or in its parameter list: taken apart
 * there, the values would stay what they were when the program started to stream in.
 */
export function bind<T extends $ZodObject>(
  definition: Definition<T, null>,
  setup: (p: Readonly<ComponentRenderProps<T>>) => () => VNodeChild,
): DefinedComponent<T> {
  return defineComponent({
    ...definition,
    component: defineView({
      name: `Intelligent${definition.name}`,
      inheritAttrs: false,
      props: componentRenderProps,
      setup: (p) => setup(p as Readonly<ComponentRenderProps<T>>),
    }),
  });
}
