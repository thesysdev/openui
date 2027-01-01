import { object as zObject } from "zod/v4";
import * as z from "zod/v4/core";
import { extendDefinition } from "./extend";
import type { DefinedAction, DefinedFunction } from "./functions";
import { ACTION_DEFS, isBuiltin, isReservedCall } from "./parser/builtins";
import type { ComponentPromptSpec, LibrarySpec, PromptSpec, ToolSpec } from "./parser/prompt";
import { generatePrompt } from "./parser/prompt";
import type {
  ActionEvent,
  BuiltinActionType,
  FunctionSchema,
  JSONSchemaDef,
  LibraryJSONSchema,
} from "./parser/types";
import {
  assertV4Schema,
  jsonSchemaNames,
  schemaSignature,
  tagPromptName,
  type SchemaRegistry,
} from "./signature";

export {
  defineAction,
  defineFunction,
  type DefinedAction,
  type DefinedFunction,
} from "./functions";
export type { LibraryJSONSchema } from "./parser/types";
export { buildSignature, tagSchemaId } from "./signature";

// ─── Sub-component type ──────────────────────────────────────────────────────

/**
 * Runtime shape of a parsed sub-component element as seen by parent renderers.
 */
export type SubComponentOf<P> = {
  type: "element";
  typeName: string;
  props: P;
  partial: boolean;
};

// ─── Renderer types (framework-generic) ──────────────────────────────────────

/**
 * The props passed to every component renderer.
 *
 * Framework adapters narrow `RenderNode`:
 * - React:  RenderNode = ReactNode
 * - Svelte: RenderNode = Snippet<[unknown]>
 * - Vue:    RenderNode = VNode
 */
export interface ComponentRenderProps<P = Record<string, unknown>, RenderNode = unknown> {
  props: P;
  renderNode: (value: unknown) => RenderNode;
  /** The statement ID from the parsed program (e.g., "header", "prose1"). Undefined for inline components. */
  statementId?: string;
}

// ─── DefinedComponent (framework-generic) ────────────────────────────────────

/**
 * A fully defined component. The `C` parameter represents the
 * framework-specific component/renderer type. lang-core never
 * inspects this value — it is stored opaquely and consumed
 * by the framework adapter's Renderer.
 */
export interface DefinedComponent<T extends z.$ZodObject = z.$ZodObject, C = unknown> {
  name: string;
  props: T;
  description: string;
  component: C;
  /** Use in parent schemas: `z.array(ChildComponent.ref)` */
  ref: z.$ZodType<SubComponentOf<T extends z.$ZodType<infer O> ? O : any>>;
}

/**
 * Define a component with name, schema, description, and renderer.
 * Tags the schema with the component name so it resolves in prompt
 * signatures even if the component isn't in every library.
 */
export function defineComponent<T extends z.$ZodObject, C>(config: {
  name: string;
  props: T;
  description: string;
  component: C;
}): DefinedComponent<T, C> {
  assertV4Schema(config.props, config.name);
  tagPromptName(config.props, config.name);
  return {
    ...config,
    ref: config.props as unknown as z.$ZodType<
      SubComponentOf<T extends z.$ZodType<infer O> ? O : any>
    >,
  };
}

// ─── Groups & Prompt Options ─────────────────────────────────────────────────

export interface ComponentGroup {
  name: string;
  components: string[];
  /**
   * Extra guidance printed under the group. A note that only makes sense with a
   * prompt feature can name it, and is then left out when that feature is off:
   * `{ text: '- …', requires: "bindings" }`.
   */
  notes?: (string | PromptNote)[];
}

/** Optional prompt features that a note or rule can depend on. */
export type PromptFeature = "toolCalls" | "bindings" | "builtinFunctions";

/**
 * A note or rule that is only printed when every feature it names is enabled.
 * Everything else is printed unconditionally.
 */
export interface PromptNote {
  text: string;
  requires: PromptFeature | PromptFeature[];
}

/** True when every required feature is on. A plain string needs nothing. */
export function noteApplies(
  note: string | PromptNote,
  on: Record<PromptFeature, boolean>,
): boolean {
  if (typeof note === "string") return true;
  const needs = Array.isArray(note.requires) ? note.requires : [note.requires];
  return needs.every((f) => on[f]);
}

/** A rule is a note: a plain string, or one that names the features it needs. */
export type PromptRule = string | PromptNote;

/** Tool descriptor for prompt generation — simple string or rich ToolSpec. */
export type ToolDescriptor = string | ToolSpec;

export interface PromptOptions {
  preamble?: string;
  /** Extra rules, printed after the built-in guidance. A rule that assumes a feature can name it and is skipped when that feature is off. */
  additionalRules?: PromptRule[];
  /** Examples shown when no tools are present (static/layout patterns). */
  examples?: string[];
  /** Examples shown when tools ARE present (Query/Mutation patterns). Takes priority over `examples`. */
  toolExamples?: string[];
  /** Available tools for Query() — string names or rich ToolSpec descriptors injected into the prompt. */
  tools?: ToolDescriptor[];
  /** Enable edit-mode instructions in the prompt. */
  editMode?: boolean;
  /** Enable inline mode — LLM can respond with text + optional openui-lang fenced code. */
  inlineMode?: boolean;
  /** Enable Query(), Mutation(), @Run, tool workflow. Default: true if tools provided. */
  toolCalls?: boolean;
  /** Enable $variables, @Set, @Reset, interactive filters. Default: true if toolCalls. */
  bindings?: boolean;
  /** List the built-in functions (@Count, @Sum, ...). Default: true if toolCalls or bindings. */
  builtinFunctions?: boolean;
}

function buildComponentSpecs(
  components: Record<string, DefinedComponent<any, any>>,
  reg: SchemaRegistry,
): Record<string, ComponentPromptSpec> {
  const specs: Record<string, ComponentPromptSpec> = {};
  for (const [name, def] of Object.entries(components)) {
    specs[name] = {
      signature: schemaSignature(name, def.props, undefined, reg),
      description: def.description,
    };
  }
  return specs;
}

type CallDefinition = DefinedFunction<any, any> | DefinedAction<any>;

/** Function or action specs in the same shape as component specs. Undefined when there are none. */
function buildCallSpecs(
  calls: Record<string, CallDefinition>,
  reg: SchemaRegistry,
): Record<string, ComponentPromptSpec> | undefined {
  const entries = Object.entries(calls);
  if (!entries.length) return undefined;
  const specs: Record<string, ComponentPromptSpec> = {};
  for (const [name, def] of entries) {
    specs[name] = {
      signature: schemaSignature(
        name,
        def.params,
        "returns" in def ? def.returns : undefined,
        reg,
        true,
      ),
      description: def.description,
    };
  }
  return specs;
}

// ─── Library ────────────────────────────────────────────────────────────────

export type AnyAction = DefinedAction<any, string>;

export interface Library<C = unknown, A extends AnyAction = AnyAction> {
  readonly components: Record<string, DefinedComponent<any, C>>;
  readonly componentGroups: ComponentGroup[] | undefined;
  /** Library functions keyed by name; optional so hand-built libraries without them still type-check. */
  readonly functions?: Record<string, DefinedFunction<any, any>>;
  /** Custom actions keyed by name; optional like `functions`. */
  readonly actions?: { readonly [K in A as K["name"]]: K };
  readonly root: string | undefined;
  readonly id: string | undefined;
  /** Instance id minted by `createLibrary()`. Distinct from the optional public `id`. */
  readonly __libraryId: string;

  prompt(options?: PromptOptions): string;
  toSpec(): PromptSpec;
  toJSONSchema(): LibraryJSONSchema;
  /** Derive a new library (the base stays untouched); create it at module scope, parsers memoize by identity. */
  extend?<A2 extends AnyAction = never>(
    extension: LibraryExtension<C, A2>,
  ): Required<Library<C, A | A2>>;
}

export interface LibraryExtension<C = unknown, A extends AnyAction = AnyAction> {
  components?: {
    /** New components; with `slots` ("Parent.prop", or "Parent" with one slot) they join those unions. */
    add?: (DefinedComponent<any, C> | { component: DefinedComponent<any, C>; slots: string[] })[];
    /** Replacements (schema and renderer) by name. Every parent points at the new one. */
    override?: DefinedComponent<any, C>[];
    /**
     * Names to drop from the library, every parent union and componentGroups.
     * Throws when a prop would be left with no type, even an optional one
     * (`image?: Image` with Image removed): override that parent instead.
     */
    remove?: string[];
  };
  functions?: ExtensionVerbs<DefinedFunction<any, any>>;
  actions?: ExtensionVerbs<A>;
}

interface ExtensionVerbs<T> {
  /** Joins the library and is listed in the prompt. */
  add?: T[];
}

type LibraryAction<L> = L extends { readonly actions?: infer R }
  ? NonNullable<R>[keyof NonNullable<R>]
  : never;
type CustomActionEvent<A> =
  A extends DefinedAction<infer T, infer N>
    ? Omit<ActionEvent, "type" | "params"> & { type: N; params: z.infer<T> }
    : never;

/** The `onAction` event for library `L`: a union discriminated on `type` when it has custom actions. */
export type LibraryActionEvent<L> = [LibraryAction<L>] extends [never]
  ? ActionEvent
  : string extends LibraryAction<L>["name"]
    ? ActionEvent
    : | (Omit<ActionEvent, "type"> & { type: `${BuiltinActionType}` | "custom" })
      | CustomActionEvent<LibraryAction<L>>;

export interface LibraryDefinition<C = unknown, A extends AnyAction = AnyAction> {
  components: DefinedComponent<any, C>[];
  componentGroups?: ComponentGroup[];
  /** Library functions, called as `@Name(...)` in programs. */
  functions?: DefinedFunction<any, any>[];
  /** Custom actions, used as `@Name(...)` steps in action props. */
  actions?: A[];
  root?: string;
  id?: string;
}

let fallbackLibraryId = 0;

function createLibraryId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  fallbackLibraryId += 1;
  return `openui-lib-${Date.now().toString(36)}-${fallbackLibraryId.toString(36)}`;
}

/**
 * Create a component library from an array of defined components.
 */
// A defaults to never so a library without actions extends to a real union.
export function createLibrary<C = unknown, A extends AnyAction = never>(
  input: LibraryDefinition<C, A>,
): Required<Library<C, A>> {
  const componentsRecord: Record<string, DefinedComponent<any, C>> = {};
  const reg = z.registry<{ id: string }>();
  const __libraryId = createLibraryId();

  for (const comp of input.components) {
    reg.add(comp.props as z.$ZodType, { id: comp.name });
    componentsRecord[comp.name] = comp;
  }

  // Action slots are $refs like component slots; a component of the same name wins
  for (const [id, schema] of Object.entries(ACTION_DEFS)) {
    if (!componentsRecord[id]) reg.add(schema, { id });
  }

  if (input.root && !componentsRecord[input.root]) {
    const available = Object.keys(componentsRecord).join(", ");
    throw new Error(
      `[createLibrary] Root component "${input.root}" was not found in components. Available components: ${available}`,
    );
  }

  const names = new Set(Object.keys(componentsRecord));
  const claim = (kind: string, name: string) => {
    if (isBuiltin(name) || isReservedCall(name) || names.has(name)) {
      throw new Error(
        `[createLibrary] ${kind} "${name}" collides with a built-in, component, function, or action of the same name. Rename it.`,
      );
    }
    names.add(name);
  };
  const functionsRecord: Record<string, DefinedFunction<any, any>> = {};
  for (const fn of input.functions ?? []) {
    claim("Function", fn.name);
    functionsRecord[fn.name] = fn;
  }
  const actionsRecord: Record<string, DefinedAction<any>> = {};
  for (const action of input.actions ?? []) {
    claim("Action", action.name);
    actionsRecord[action.name] = action;
    reg.add(action.ref, { id: action.name });
  }
  const callSpecs = () => {
    const functions = buildCallSpecs(functionsRecord, reg);
    const actions = buildCallSpecs(actionsRecord, reg);
    return { ...(functions ? { functions } : {}), ...(actions ? { actions } : {}) };
  };

  const library: Required<Library<C, A>> = {
    components: componentsRecord,
    componentGroups: input.componentGroups,
    functions: functionsRecord,
    actions: actionsRecord as Required<Library<C, A>>["actions"],
    root: input.root,
    id: input.id,
    __libraryId,

    prompt(options?: PromptOptions): string {
      const spec: PromptSpec = {
        root: input.root,
        components: buildComponentSpecs(componentsRecord, reg),
        componentGroups: input.componentGroups,
        ...callSpecs(),
        ...promptSchema(),
        ...options,
      };
      return generatePrompt(spec);
    },

    toSpec(): LibrarySpec {
      return {
        root: input.root,
        components: buildComponentSpecs(componentsRecord, reg),
        componentGroups: input.componentGroups,
        ...callSpecs(),
        schema: buildJSONSchema(),
        ...(input.id !== undefined ? { id: input.id } : {}),
      };
    },

    toJSONSchema(): LibraryJSONSchema {
      return buildJSONSchema();
    },

    // lib.extend({ components: { add: [ProductCard] }, functions: { add: [percent] } })
    extend<A2 extends AnyAction = never>(extension: LibraryExtension<C, A2>) {
      return createLibrary(extendDefinition<C>(input, extension)) as Required<Library<C, A | A2>>;
    },
  };

  // The JSON schema for the prompt's named types. A prop zod cannot write as
  // JSON (z.date(), .transform()) leaves the prompt without them, as before.
  function promptSchema(): { schema?: LibraryJSONSchema } {
    try {
      const schema = buildJSONSchema();
      // A default that differs between two builds comes from a function: the prompt leaves it out
      dropChangingDefaults(schema, buildJSONSchema());
      return { schema };
    } catch {
      return {};
    }
  }

  // Component refs resolve against the library's top-level $defs
  function toCallJSONSchema(schema: z.$ZodType): Record<string, unknown> {
    const { $schema: _, $defs: __, ...rest } = z.toJSONSchema(schema, { metadata: reg });
    return rest;
  }

  function callSchemas(
    calls: Record<string, CallDefinition>,
  ): Record<string, FunctionSchema> | undefined {
    const entries = Object.entries(calls);
    if (!entries.length) return undefined;
    return Object.fromEntries(
      entries.map(([name, def]) => [
        name,
        {
          description: def.description,
          params: toCallJSONSchema(def.params) as JSONSchemaDef,
          ...("returns" in def && def.returns ? { returns: toCallJSONSchema(def.returns) } : {}),
        },
      ]),
    );
  }

  function buildJSONSchema(): LibraryJSONSchema {
    const combinedSchema = zObject(
      Object.fromEntries(Object.entries(componentsRecord).map(([k, v]) => [k, v.props])) as any,
    );
    // Components and actions get their $defs id from the registry. A
    // tagSchemaId type (e.g. Format) gets its name as id, so zod writes it once
    // in $defs and $refs it. zod throws on a duplicate id, so a name already
    // taken by a component, an action or a different schema stays inline.
    const taken = new Set([
      ...Object.keys(componentsRecord),
      ...Object.keys(ACTION_DEFS),
      ...Object.keys(actionsRecord),
    ]);
    const owners = new Map<string, z.$ZodType>();
    // zod only calls get() on the metadata registry
    const metadata = {
      get(s: z.$ZodType) {
        const meta = reg.get(s);
        if (meta) return meta;
        const name = jsonSchemaNames.get(s);
        if (!name || taken.has(name)) return undefined;
        if (!owners.has(name)) owners.set(name, s);
        return owners.get(name) === s ? { id: name } : undefined;
      },
    } as unknown as SchemaRegistry;
    const schema = z.toJSONSchema(combinedSchema, { metadata }) as LibraryJSONSchema;
    // zod only serializes what lives on the zod schemas / the metadata
    // registry, so component descriptions (a defineComponent field) must be
    // merged in explicitly — without this the serialized library loses them.
    for (const [name, comp] of Object.entries(componentsRecord)) {
      const def = schema.$defs?.[name];
      if (def && comp.description) def.description = comp.description;
    }
    const functions = callSchemas(functionsRecord);
    if (functions) schema.functions = functions;
    const actions = callSchemas(actionsRecord);
    if (actions) schema.actions = actions;
    return schema;
  }

  return library;
}

function dropChangingDefaults(node: unknown, again: unknown): void {
  if (!node || typeof node !== "object" || !again || typeof again !== "object") return;
  const a = node as Record<string, any>;
  const b = again as Record<string, any>;
  // A prop whose default changes prints like any prop that may be left out: `t?: string`
  if (a["properties"] && typeof a["properties"] === "object") {
    for (const [key, prop] of Object.entries<any>(a["properties"])) {
      if (
        prop &&
        "default" in prop &&
        JSON.stringify(prop.default) !== JSON.stringify(b["properties"]?.[key]?.default)
      ) {
        delete prop.default;
        if (Array.isArray(a["required"]))
          a["required"] = a["required"].filter((k: string) => k !== key);
      }
    }
  }
  for (const key of Object.keys(a)) dropChangingDefaults(a[key], b[key]);
}
