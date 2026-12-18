import * as z from "zod/v4/core";
import type { ActionRef } from "./parser/builtins";
import { isReactiveSchema } from "./reactive";

// Zod introspection and the one prompt signature builder for components,
// functions and actions.

// ─── Schema ID tagging ─────────────────────────────────────────────────────
// WeakMap-based naming for schemas. defineComponent names component schemas
// in prompts automatically. tagSchemaId names a shared prop type (e.g. Format)
// in both the prompt and the library's JSON schema.

// Every name a prompt signature prints: components, tagSchemaId types, `$variable`
const promptNames = new WeakMap<object, string>();

// Only tagSchemaId's names: the library's JSON schema puts these in $defs once and $refs them
export const jsonSchemaNames = new WeakMap<object, string>();

/**
 * Name a shared prop type (e.g. Format). Signatures print the name, and the
 * library's JSON schema puts the type in $defs once and $refs it.
 */
export function tagSchemaId(schema: object, id: string): void {
  promptNames.set(schema, id);
  jsonSchemaNames.set(schema, id);
}

/** Name a schema in prompt signatures only, e.g. a component's props or `$variable`. */
export function tagPromptName(schema: object, id: string): void {
  promptNames.set(schema, id);
}

// Action refs print as `@Name` in signatures: share?: @CopyToClipboard | @OpenUrl
const actionRefTags = new WeakMap<object, string>();

// actionRef("OpenUrl", data) -> `$defs.OpenUrl` = data in JSON, `@OpenUrl` in prompt signatures
export function actionRef(name: string, data: z.$ZodType): ActionRef {
  actionRefTags.set(data, name);
  return data as unknown as ActionRef;
}

// A cloned schema keeps its prompt name: Card's clone still prints as Card, an action ref as @Name.
// It does not keep a tagSchemaId $defs name: the clone is a different type, so its JSON is inlined.
export function copySchemaTags(from: object, to: object): void {
  const id = promptNames.get(from);
  if (id) promptNames.set(to, id);
  const action = actionRefTags.get(from);
  if (action) actionRefTags.set(to, action);
}

// ─── Zod v3 detection ──────────────────────────────────────────────────────

export function assertV4Schema(schema: unknown, componentName: string): void {
  if (schema != null && typeof schema === "object" && "_def" in schema && !("_zod" in schema)) {
    throw new Error(
      `[OpenUI] Component "${componentName}" was defined with a Zod 3 schema. ` +
        `OpenUI requires Zod 4 schemas. ` +
        `If you're on zod@3.25+, import from "zod/v4" instead of "zod". ` +
        `See: https://zod.dev/v4/versioning`,
    );
  }
}

// ─── Zod introspection ──────────────────────────────────────────────────────

export function getZodDef(schema: unknown): any {
  return (schema as any)?._zod?.def;
}

/**
 * What the optional/default/nullable wrappers around a schema say, read
 * through every layer: `z.number().nullable().optional()` is both.
 * - optional: the argument may be left out (`.optional()` or `.default()`)
 * - nullable: `null` is an allowed value
 * - default: the value used when the argument is left out, as JSON text
 */
interface WrapperInfo {
  optional: boolean;
  nullable: boolean;
  defaultJson?: string;
}

function readWrappers(schema: unknown): WrapperInfo {
  const info: WrapperInfo = { optional: false, nullable: false };
  let def = getZodDef(schema);
  // A default fills a left-out prop only when it is the outer wrapper:
  // `.default(1).optional()` and `.default(1).nullable()` leave it unfilled
  if (def?.type === "default") {
    info.optional = true;
    info.defaultJson = defaultJson(def);
  }
  while (def?.type === "optional" || def?.type === "default" || def?.type === "nullable") {
    if (def.type === "nullable") info.nullable = true;
    if (def.type === "optional") info.optional = true;
    def = getZodDef(def.innerType);
  }
  return info;
}

// The default as JSON text, or undefined when it has none, cannot be written
// as JSON, or depends on the time or on chance (a function default such as a
// timestamp): prompts stay the same on every call
function defaultJson(def: { defaultValue?: unknown }): string | undefined {
  try {
    const first = JSON.stringify(def.defaultValue);
    if (first === undefined) return undefined;
    return first === readElsewhen(() => JSON.stringify(def.defaultValue)) ? first : undefined;
  } catch {
    return undefined;
  }
}

// zod reads a function default and a fixed one through the same getter. Read it
// again a day later and with other random numbers: a fixed default is unchanged
export function readElsewhen<T>(read: () => T): T {
  const RealDate = globalThis.Date;
  const realRandom = Math.random;
  const later = RealDate.now() + 86_400_000;
  class LaterDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(later);
      else super(...(args as [string]));
    }
    static override now() {
      return later;
    }
  }
  globalThis.Date = LaterDate as DateConstructor;
  Math.random = () => 0.123456789;
  try {
    return read();
  } finally {
    globalThis.Date = RealDate;
    Math.random = realRandom;
  }
}

// `a | b` at the top level, outside quotes and brackets: needs parentheses inside `T[]`.
export function hasTopLevelUnion(type: string): boolean {
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < type.length; i++) {
    const ch = type[i];
    if (quoted) {
      if (ch === "\\") i++;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === "(" || ch === "{" || ch === "[" || ch === "<") depth++;
    else if (ch === ")" || ch === "}" || ch === "]" || ch === ">") depth--;
    else if (ch === "|" && depth === 0) return true;
  }
  return false;
}

export function unwrap(schema: unknown): unknown {
  let s = schema;
  let def = getZodDef(s);
  while (def?.type === "optional" || def?.type === "default" || def?.type === "nullable") {
    s = def.innerType;
    def = getZodDef(s);
  }
  return s;
}

function isArrayType(schema: unknown): boolean {
  return getZodDef(unwrap(schema))?.type === "array";
}

export type SchemaRegistry = ReturnType<typeof z.registry<{ id: string }>>;

function getSchemaId(schema: unknown, reg?: SchemaRegistry): string | undefined {
  // Check per-library registry first
  try {
    const meta = reg?.get(schema as z.$ZodType) as { id?: string } | undefined;
    if (meta?.id) return meta.id;
  } catch {
    // not registered — fall through
  }
  // Fallback: WeakMap tags from defineComponent / tagSchemaId
  if (typeof schema === "object" && schema !== null) {
    return promptNames.get(schema);
  }
  return undefined;
}

export function getUnionOptions(schema: unknown): unknown[] | undefined {
  const def = getZodDef(schema);
  if (def?.type === "union" && Array.isArray(def.options)) return def.options;
  return undefined;
}

// ─── Type printing ──────────────────────────────────────────────────────────

interface PrintContext {
  reg?: SchemaRegistry;
  // Function and action signatures: their JSON schema inlines tagSchemaId types,
  // so their prompt text does too
  inlineNamedTypes: boolean;
  // The schemas being printed: a recursive type prints its name, or any, where it repeats
  printing: Set<unknown>;
}

/** The type of a prop as a signature prints it: `number | null`, `$binding<string>`. */
function printType(schema: unknown, ctx: PrintContext): string | undefined {
  const inner = unwrap(schema);
  let type: string | undefined;
  if (ctx.printing.has(inner)) {
    type = getSchemaId(inner, ctx.reg) ?? "any";
  } else {
    ctx.printing.add(inner);
    type = printStructure(inner, ctx);
    ctx.printing.delete(inner);
  }
  if (!type) return undefined;
  if (readWrappers(schema).nullable && type !== "any" && !/(^| \| )null$/.test(type)) {
    type = `${type} | null`;
  }
  return isReactiveSchema(schema) ? `$binding<${type}>` : type;
}

/** The type of an unwrapped schema: its name, or its structure. */
function printStructure(inner: unknown, ctx: PrintContext): string | undefined {
  const action = actionRefTags.get(inner as object);
  if (action) return `@${action}`;
  if (!(ctx.inlineNamedTypes && jsonSchemaNames.has(inner as object))) {
    const id = getSchemaId(inner, ctx.reg);
    if (id) return id;
  }

  const options = getUnionOptions(inner);
  if (options) {
    const types = options.map((o) => printType(o, ctx)).filter(Boolean);
    if (types.length > 0) return types.join(" | ");
  }

  const def = getZodDef(inner);
  switch (def?.type) {
    case "string":
    case "number":
    case "boolean":
    case "any":
    case "null":
      return def.type;
    case "array":
      return printArray(def.element ?? def.innerType, ctx);
    case "record":
      return `Record<${printType(def.keyType, ctx) ?? "string"}, ${printType(def.valueType, ctx) ?? "any"}>`;
    case "enum": {
      const values = Array.isArray(def.values)
        ? def.values
        : def.entries && typeof def.entries === "object"
          ? Object.keys(def.entries)
          : undefined;
      if (values) return values.map((v: string) => `"${v}"`).join(" | ");
      break;
    }
    case "literal":
      if (Array.isArray(def.values) && def.values.length === 1) {
        const v = def.values[0];
        return typeof v === "string" ? `"${v}"` : String(v);
      }
      break;
    case "object":
      if (def.shape && typeof def.shape === "object") return printObject(def.shape, ctx);
      break;
  }
  // Unrecognized Zod types (z.tuple, z.date, ...): the LLM sees `param: any`, not a bare `param`
  return "any";
}

function printArray(element: unknown, ctx: PrintContext): string | undefined {
  if (!element) return undefined;
  const type = printType(element, ctx);
  if (!type) return undefined;
  // A union element needs parentheses: `(A | B)[]`
  const isUnion = getUnionOptions(unwrap(element)) !== undefined;
  return isUnion || hasTopLevelUnion(type) ? `(${type})[]` : `${type}[]`;
}

function printObject(shape: Record<string, unknown>, ctx: PrintContext): string {
  const fields = Object.entries(shape).map(([name, fieldSchema]) => {
    const wrappers = readWrappers(fieldSchema);
    const opt = wrappers.optional ? "?" : "";
    const type = printType(fieldSchema, ctx);
    const dflt = wrappers.defaultJson !== undefined ? ` = ${wrappers.defaultJson}` : "";
    return type ? `${name}${opt}: ${type}${dflt}` : `${name}${opt}`;
  });
  return `{${fields.join(", ")}}`;
}

// ─── Field analysis & signature generation ──────────────────────────────────

interface FieldInfo {
  name: string;
  isOptional: boolean;
  isArray: boolean;
  typeAnnotation?: string;
  /** The default as JSON text, printed `= value` */
  defaultJson?: string;
}

function analyzeFields(shape: Record<string, z.$ZodType>, ctx: PrintContext): FieldInfo[] {
  return Object.entries(shape).map(([name, schema]) => {
    const wrappers = readWrappers(schema);
    return {
      name,
      isOptional: wrappers.optional,
      isArray: isArrayType(schema),
      typeAnnotation: printType(schema, ctx),
      ...(wrappers.defaultJson !== undefined ? { defaultJson: wrappers.defaultJson } : {}),
    };
  });
}

export function buildSignature(componentName: string, fields: FieldInfo[]): string {
  const params = fields.map((f) => {
    if (f.typeAnnotation) {
      const dflt = f.defaultJson !== undefined ? ` = ${f.defaultJson}` : "";
      return f.isOptional
        ? `${f.name}?: ${f.typeAnnotation}${dflt}`
        : `${f.name}: ${f.typeAnnotation}${dflt}`;
    }
    if (f.isArray) {
      return f.isOptional ? `[${f.name}]?` : `[${f.name}]`;
    }
    return f.isOptional ? `${f.name}?` : f.name;
  });
  return `${componentName}(${params.join(", ")})`;
}

/**
 * Prompt signature of a component, function or action: `Name(a: T, b?: U)`,
 * plus ` → R` when it declares a return type. Key order is the positional order.
 * Functions and actions pass `inlineNamedTypes`: their JSON schema inlines named types.
 */
export function schemaSignature(
  name: string,
  params: z.$ZodObject,
  returns?: z.$ZodType,
  reg?: SchemaRegistry,
  inlineNamedTypes = false,
): string {
  const ctx: PrintContext = { reg, inlineNamedTypes, printing: new Set() };
  const signature = buildSignature(name, analyzeFields(params._zod.def.shape, ctx));
  const type = returns && printType(returns, ctx);
  return type ? `${signature} → ${type}` : signature;
}
