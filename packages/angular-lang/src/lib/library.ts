import type { InputSignal, Type } from "@angular/core";
import {
  createLibrary as coreCreateLibrary,
  defineComponent as coreDefineComponent,
  type ComponentRenderProps as CoreComponentRenderProps,
  type DefinedComponent as CoreDefinedComponent,
  type Library as CoreLibrary,
  type LibraryDefinition as CoreLibraryDefinition,
  type LibraryExtension as CoreLibraryExtension,
  type DefinedAction,
} from "@openuidev/lang-core";
import { publishedLibrary } from "@openuidev/lang-core/runtime";
import type { z } from "zod/v4";
import type { $ZodObject, $ZodType } from "zod/v4/core";
import { autoMountDevtools } from "./devtools";

/** Angular's dev-mode flag; false in production builds. */
declare const ngDevMode: unknown;

export type {
  ComponentGroup,
  PromptOptions,
  SubComponentOf,
  ToolDescriptor,
} from "@openuidev/lang-core";

/** A Zod schema's output type, or `P` itself when it is not a schema. */
type PropsFrom<P> = P extends $ZodType ? z.infer<P> : P;

/**
 * What a component renders from. `P` is the props type or its Zod schema:
 * `ComponentRenderProps<typeof schema>` is `ComponentRenderProps<z.infer<typeof schema>>`.
 */
export interface ComponentRenderProps<P = Record<string, unknown>> extends CoreComponentRenderProps<
  PropsFrom<P>,
  unknown
> {}

/**
 * Angular component type registered in an OpenUI library. The renderer creates it dynamically
 * and sets the inputs it declares among `props`, `renderNode` and `statementId`.
 */
export type ComponentRenderer = Type<object>;

export type DefinedComponent<T extends $ZodObject = $ZodObject> = CoreDefinedComponent<
  T,
  ComponentRenderer
>;

type AnyAction = DefinedAction<any, string>;

export type Library<A extends AnyAction = AnyAction> = CoreLibrary<ComponentRenderer, A>;

export type LibraryDefinition<A extends AnyAction = AnyAction> = CoreLibraryDefinition<
  ComponentRenderer,
  A
>;

export type LibraryExtension<A extends AnyAction = AnyAction> = CoreLibraryExtension<
  ComponentRenderer,
  A
>;

/**
 * The type of a component's `props` input: a signal input or a plain `@Input()` field. A
 * component without a `props` input ignores the props, so it accepts any schema (`unknown`).
 */
export type PropsOf<I> = I extends { props: InputSignal<infer P> }
  ? P
  : I extends { props?: infer P }
    ? P
    : "props" extends keyof I
      ? never
      : unknown;

/**
 * Checks that the component's `props` input accepts every value the schema produces
 * (contravariant: the component may accept more). A mismatch names both types.
 */
export type AcceptsSchema<T extends $ZodObject, C extends Type<object>> = [z.infer<T>] extends [
  PropsOf<InstanceType<C>>,
]
  ? unknown
  : { "component props do not accept the schema": [z.infer<T>, PropsOf<InstanceType<C>>] };

/**
 * Define a single Angular-rendered OpenUI component. The component's `props` input must accept
 * the schema's output type, so a schema and component that do not fit fail to compile.
 */
export function defineComponent<
  T extends $ZodObject,
  C extends Type<object> = Type<object>,
>(config: {
  name: string;
  description: string;
  props: T;
  component: C & AcceptsSchema<T, C>;
}): DefinedComponent<T> {
  return coreDefineComponent<T, ComponentRenderer>(config);
}

/** Create an Angular OpenUI component library (`library.extend` derives a new one). */
export function createLibrary<A extends AnyAction = never>(
  input: LibraryDefinition<A>,
): Required<Library<A>> {
  const library = coreCreateLibrary<ComponentRenderer, A>(input);
  // Dev mode only: Angular's production builds set ngDevMode to false and drop this branch.
  if (typeof ngDevMode === "undefined" || ngDevMode) {
    autoMountDevtools();
    return publishedLibrary(library);
  }
  return library;
}
