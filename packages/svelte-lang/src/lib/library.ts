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
import type { Component, Snippet } from "svelte";
import type { z } from "zod/v4";
import type { $ZodObject, $ZodType } from "zod/v4/core";

// ─── Svelte-specific types ──────────────────────────────────────────────────

/** The props type for a Zod schema, or the type itself when it is not a schema. */
export type InferProps<P> = P extends $ZodType ? z.infer<P> : P;

/**
 * A component's props: `ComponentRenderProps<typeof schema>` (or a props type).
 *
 * @example
 * ```ts
 * let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();
 * ```
 */
export interface ComponentRenderProps<P = Record<string, unknown>> extends Omit<
  CoreRenderProps<InferProps<P>>,
  "renderNode"
> {
  /** Renders any value (element, array, primitive): `{@render renderNode(props.children)}`. */
  renderNode: Snippet<[unknown]>;
}

// The schema's fields at the top level. A field named like one of the three props below is
// reachable through `props` only.
type FlatProps<P> = Omit<InferProps<P>, "props" | "renderNode" | "statementId">;

/**
 * A component's props with the schema's fields at the top level, next to `props`:
 * `ComponentProps<typeof schema>` (or a props type).
 *
 * @example
 * ```ts
 * let { title, tone = "plain", renderNode }: ComponentProps<typeof schema> = $props();
 * ```
 */
export type ComponentProps<P = Record<string, unknown>> = ComponentRenderProps<P> & FlatProps<P>;

// Spelled out rather than ComponentRenderProps<P>, so a component typed by the schema and one
// typed by its z.infer are compared by their props. `any` is any component: a library holds
// components of every schema.
export type ComponentRenderer<P = Record<string, unknown>> = 0 extends 1 & P
  ? Component<any>
  : Component<
      Omit<CoreRenderProps<InferProps<P>>, "renderNode"> & {
        renderNode: Snippet<[unknown]>;
      } & FlatProps<P>
    >;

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

// ─── defineComponent (Svelte) ───────────────────────────────────────────────

/**
 * Define a component with name, schema, description, and renderer.
 * Returns a `.ref` for parent schemas.
 *
 * @example
 * ```ts
 * const TabItem = defineComponent({
 *   name: "TabItem",
 *   props: z.object({ value: z.string(), trigger: z.string(), content: z.array(ContentChildUnion) }),
 *   description: "Tab panel",
 *   component: TabItemRenderer,
 * });
 * ```
 */
export function defineComponent<T extends $ZodObject>(config: {
  name: string;
  props: T;
  description: string;
  // A component without $props() is typed Component<Record<string, never>>: it ignores its props
  component: ComponentRenderer<z.infer<T>> | Component<Record<string, never>>;
}): DefinedComponent<T> {
  return coreDefineComponent<T, ComponentRenderer<z.infer<T>>>(
    config as typeof config & { component: ComponentRenderer<z.infer<T>> },
  );
}

// ─── createLibrary (Svelte) ─────────────────────────────────────────────────

/**
 * Create a component library from an array of defined components.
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
  return coreCreateLibrary<ComponentRenderer<any>, A>(input);
}
