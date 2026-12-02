import {
  createLibrary as coreCreateLibrary,
  defineComponent as coreDefineComponent,
  type DefinedComponent as CoreDefinedComponent,
  type Library as CoreLibrary,
  type LibraryDefinition as CoreLibraryDefinition,
  type LibraryExtension as CoreLibraryExtension,
  type ComponentRenderProps as CoreRenderProps,
  type DefinedAction,
} from "@openuidev/lang-core";
import {
  markRaw,
  defineComponent as vueDefineComponent,
  type Component,
  type PropType,
  type VNode,
  type VNodeChild,
} from "vue";
import type { z } from "zod/v4";
import type { $ZodObject } from "zod/v4/core";

// Re-export framework-agnostic types unchanged
export type {
  ComponentGroup,
  LibraryJSONSchema,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "@openuidev/lang-core";

// ─── Vue-specific types ──────────────────────────────────────────────────────

/**
 * What `renderNode` returns: a VNode for an element, one keyed Fragment per array item (arrays
 * stay nested, as React's `key={i}`), a string for a scalar, `undefined` for nothing. Every
 * member is a valid `h()` child, so `h("div", p.renderNode(p.props.children))` type-checks.
 */
export type RenderNodeResult = VNode | VNode[] | string | undefined;

/**
 * Props passed to every component renderer: `props`, `renderNode` and `statementId`. A
 * component with a `props` option receives only the ones it declares (so nothing falls
 * through as a DOM attribute); a plain function component receives all three. Read state through the composables (`useStateField`, `useGetFieldValue`, ...): they are
 * tracked, so the component re-renders when the state it reads changes.
 */
export type ComponentRenderProps<P = Record<string, unknown>> = CoreRenderProps<
  P,
  RenderNodeResult
>;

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
 */
export function createLibrary<A extends AnyAction = never>(
  input: LibraryDefinition<A>,
): Required<Library<A>> {
  return raw(coreCreateLibrary<ComponentRenderer<any>, A>(input));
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

// ─── defineRenderer (Vue) ────────────────────────────────────────────────────

/** The runtime props a component renderer declares: `props`, `renderNode` and `statementId`. */
export const componentRenderProps = {
  props: { type: Object as PropType<any>, required: true as const },
  renderNode: {
    type: Function as PropType<(value: unknown) => RenderNodeResult>,
    required: true as const,
  },
  statementId: String,
};

/**
 * Define a component renderer with typed props. `setup` runs once per instance and returns
 * the render function; read `p.props` inside it (or in getters) to follow updates.
 *
 * @example
 * ```ts
 * const Badge = defineRenderer<{ label: string }>((p) => () => h("span", p.props.label));
 * ```
 */
export function defineRenderer<P>(
  setup: (p: ComponentRenderProps<P>) => () => VNodeChild,
  options: { name?: string } = {},
): ComponentRenderer<P> {
  return vueDefineComponent({
    name: options.name,
    props: componentRenderProps,
    setup: (p) => setup(p as ComponentRenderProps<P>),
  }) as ComponentRenderer<P>;
}
