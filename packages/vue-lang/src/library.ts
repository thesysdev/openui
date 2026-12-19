import {
  createLibrary as coreCreateLibrary,
  defineComponent as coreDefineComponent,
  type DefinedComponent as CoreDefinedComponent,
  type Library as CoreLibrary,
  type LibraryDefinition as CoreLibraryDefinition,
  type LibraryExtension as CoreLibraryExtension,
  type DefinedAction,
} from "@openuidev/lang-core";
import { publishedLibrary } from "@openuidev/lang-core/runtime";
import { markRaw, type Component, type PropType, type VNode } from "vue";
import type { z } from "zod/v4";
import type { $ZodObject, $ZodType } from "zod/v4/core";
import { isDevelopment } from "./env.js";

// Re-export framework-agnostic types unchanged
export type {
  ComponentGroup,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "@openuidev/lang-core";

// ─── Vue-specific types ──────────────────────────────────────────────────────

/**
 * What `renderNode` returns: a VNode for an element, one keyed Fragment per array item (arrays
 * stay nested, as React's `key={i}`), a string for a scalar, `null` for nothing, as in 0.4. Pass it
 * to `h()` inside a children array: `h("div", [p.renderNode(p.props.children)])`.
 */
export type RenderNodeResult = VNode | VNode[] | string | null;

/**
 * Props passed to every component renderer: `props`, `renderNode` and `statementId`. `P` is the
 * props type or the component's Zod schema: `defineProps<ComponentRenderProps<typeof Schema>>()`
 * types `props` as `z.infer<typeof Schema>`. A component with a `props` option receives only the
 * ones it declares (so nothing falls through as a DOM attribute); a plain function component
 * receives all three. Read state through the composables (`useStateField`, `useGetFieldValue`,
 * ...): they are tracked, so the component re-renders when the state it reads changes.
 *
 * The same shape as lang-core's `ComponentRenderProps`, declared here so `defineProps` resolves it
 * without lang-core's declarations, which the Vue SFC compiler before 3.5.28 fails to resolve;
 * vue-lang supports Vue from 3.5.0.
 */
export type ComponentRenderProps<P = Record<string, unknown>> = RenderProps<
  P extends $ZodType ? z.infer<P> : P
>;

interface RenderProps<P> {
  props: P;
  renderNode: (value: unknown) => RenderNodeResult;
  /** The statement ID from the parsed program (e.g., "header", "prose1"). Undefined for inline components. */
  statementId?: string;
}

export type ComponentRenderer<P = Record<string, unknown>> = Component<ComponentRenderProps<P>>;

export type DefinedComponent<T extends $ZodObject = $ZodObject> = CoreDefinedComponent<
  T,
  ComponentRenderer<z.infer<T>>
>;

type AnyAction = DefinedAction<any, string>;

export type Library<A extends AnyAction = AnyAction> = CoreLibrary<ComponentRenderer<any>, A>;

export type LibraryDefinition<A extends AnyAction = AnyAction> = CoreLibraryDefinition<
  ComponentRenderer<any>,
  A
>;

export type LibraryExtension<A extends AnyAction = AnyAction> = CoreLibraryExtension<
  ComponentRenderer<any>,
  A
>;

// ─── defineComponent (Vue) ───────────────────────────────────────────────────

/**
 * Define a component with name, schema, description, and renderer.
 * Returns a `.ref` for parent schemas.
 *
 * @example
 * ```ts
 * import { componentRenderProps, defineComponent } from "@openuidev/vue-lang";
 * import { defineComponent as defineVueComponent, h } from "vue";
 * import { z } from "zod/v4";
 *
 * const TabItem = defineComponent({
 *   name: "TabItem",
 *   props: z.object({ value: z.string(), trigger: z.string(), content: z.array(ContentChildUnion) }),
 *   description: "Tab panel",
 *   component: defineVueComponent({
 *     props: componentRenderProps,
 *     setup: (p) => () => h("section", [p.renderNode(p.props.content)]),
 *   }),
 * });
 * ```
 */
export function defineComponent<T extends $ZodObject>(config: {
  name: string;
  props: T;
  description: string;
  component: ComponentRenderer<z.infer<T>>;
}): DefinedComponent<T> {
  return coreDefineComponent<T, ComponentRenderer<z.infer<T>>>(config);
}

// ─── createLibrary (Vue) ─────────────────────────────────────────────────────

/**
 * Create a component library from defined components, functions and custom actions.
 * `library.extend(...)` derives a new library (lang-core).
 *
 * @example
 * ```ts
 * const library = createLibrary({
 *   components: [TabItem, Tabs, Card],
 *   root: "Card",
 * });
 * ```
 */
export function createLibrary<A extends AnyAction = never>(
  input: LibraryDefinition<A>,
): Required<Library<A>> {
  const library = raw(coreCreateLibrary<ComponentRenderer<any>, A>(input));
  // Development only: devtools lists the library (and every library derived with extend()).
  return isDevelopment() ? publishedLibrary(library) : library;
}

// Never proxied, even when kept in ref() or reactive(): the zod registry looks schemas up by
// identity. Libraries derived with extend() are raw too.
function raw<A extends AnyAction>(library: Required<Library<A>>): Required<Library<A>> {
  const extend = library.extend;
  return markRaw(
    Object.assign(library, {
      extend: ((ext) => raw(extend(ext))) as Required<Library<A>>["extend"],
    }),
  );
}

// ─── Render props (Vue) ──────────────────────────────────────────────────────

/** The runtime props a component renderer declares: `props`, `renderNode` and `statementId`. */
export const componentRenderProps = {
  props: { type: Object as PropType<any>, required: true as const },
  renderNode: {
    type: Function as PropType<(value: unknown) => RenderNodeResult>,
    required: true as const,
  },
  statementId: String,
};
