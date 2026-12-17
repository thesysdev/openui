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
// A tagSchemaId type's clone is a different type: its JSON and its prompt text are inlined.
export function copySchemaTags(from: object, to: object): void {
  const id = promptNames.get(from);
  if (id && !jsonSchemaNames.has(from)) promptNames.set(to, id);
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

function getZodType(schema: unknown): string | undefined {
  return getZodDef(schema)?.type;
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
// as JSON, or changes between reads (a function default): prompts stay deterministic
function defaultJson(def: { defaultValue?: unknown }): string | undefined {
  try {
    const first = JSON.stringify(def.defaultValue);
    return first !== undefined && first === JSON.stringify(def.defaultValue) ? first : undefined;
  } catch {
    return undefined;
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
  const s = unwrap(schema);
  return getZodType(s) === "array";
}

function getArrayInnerType(schema: unknown): unknown | undefined {
  const s = unwrap(schema);
  const def = getZodDef(s);
  if (def?.type === "array") return def.element ?? def.innerType;
  return undefined;
}

function getEnumValues(schema: unknown): string[] | undefined {
  const s = unwrap(schema);
  const def = getZodDef(s);
  if (def?.type !== "enum") return undefined;
  if (Array.isArray(def.values)) return def.values;
  if (def.entries && typeof def.entries === "object") return Object.keys(def.entries);
  return undefined;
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

function getObjectShape(schema: unknown): Record<string, unknown> | undefined {
  const def = getZodDef(schema);
  if (def?.type === "object" && def.shape && typeof def.shape === "object")
    return def.shape as Record<string, unknown>;
  return undefined;
}

/**
 * Resolve the type annotation for a schema field.
 * Returns a human-readable type string for the schema.
 * If the schema is marked reactive(), prefixes with "$binding<...>".
 */
function resolveTypeAnnotation(schema: unknown, reg?: SchemaRegistry): string | undefined {
  const isReactive = isReactiveSchema(schema);
  const inner = unwrap(schema);

  const baseType = resolveBaseType(inner, reg);
  if (!baseType) return undefined;
  const type =
    readWrappers(schema).nullable && baseType !== "any" && !/(^| \| )null$/.test(baseType)
      ? `${baseType} | null`
      : baseType;
  return isReactive ? `$binding<${type}>` : type;
}

// Set while a function or action signature prints: their JSON schema inlines
// named types, so their prompt text does too
let inlineNamedTypes = false;

// The schemas being printed: a recursive type prints its name, or any, where it repeats
const printing = new Set<unknown>();

function resolveBaseType(inner: unknown, reg?: SchemaRegistry): string | undefined {
  if (printing.has(inner)) return getSchemaId(inner, reg) ?? "any";
  printing.add(inner);
  try {
    return resolveStructure(inner, reg);
  } finally {
    printing.delete(inner);
  }
}

function resolveStructure(inner: unknown, reg?: SchemaRegistry): string | undefined {
  const actionRef = typeof inner === "object" && inner !== null && actionRefTags.get(inner);
  if (actionRef) return `@${actionRef}`;
  const inlined = inlineNamedTypes && jsonSchemaNames.has(inner as object);
  const directId = inlined ? undefined : getSchemaId(inner, reg);
  if (directId) return directId;

  const unionOpts = getUnionOptions(inner);
  if (unionOpts) {
    const resolved = unionOpts.map((o) => resolveTypeAnnotation(o, reg));
    const names = resolved.filter(Boolean) as string[];
    if (names.length > 0) return names.join(" | ");
  }

  if (isArrayType(inner)) {
    const arrayInner = getArrayInnerType(inner);
    if (!arrayInner) return undefined;
    const innerType = resolveTypeAnnotation(arrayInner, reg);
    if (innerType) {
      return hasTopLevelUnion(innerType) ? `(${innerType})[]` : `${innerType}[]`;
    }
    return undefined;
  }

  const zodType = getZodType(inner);
  if (zodType === "string") return "string";
  if (zodType === "number") return "number";
  if (zodType === "boolean") return "boolean";
  if (zodType === "any") return "any";
  if (zodType === "null") return "null";

  if (zodType === "record") {
    const def = getZodDef(inner);
    const keyType = resolveTypeAnnotation(def?.keyType, reg) ?? "string";
    const valueType = resolveTypeAnnotation(def?.valueType, reg) ?? "any";
    return `Record<${keyType}, ${valueType}>`;
  }

  const enumVals = getEnumValues(inner);
  if (enumVals) return enumVals.map((v) => JSON.stringify(v)).join(" | ");

  if (zodType === "literal") {
    const vals = getZodDef(inner)?.values;
    if (Array.isArray(vals) && vals.length) return vals.map((v) => JSON.stringify(v)).join(" | ");
  }

  const shape = getObjectShape(inner);
  if (shape) {
    const fields = Object.entries(shape).map(([name, fieldSchema]) => {
      const wrappers = readWrappers(fieldSchema);
      const opt = wrappers.optional ? "?" : "";
      const fieldType = resolveTypeAnnotation(fieldSchema as z.$ZodType, reg);
      const dflt = wrappers.defaultJson !== undefined ? ` = ${wrappers.defaultJson}` : "";
      return fieldType ? `${key(name)}${opt}: ${fieldType}${dflt}` : `${key(name)}${opt}`;
    });
    return `{${fields.join(", ")}}`;
  }

  // Fallback for unrecognized Zod types (z.tuple, z.date, etc.)
  // "any" is safer than undefined — the LLM sees `param: any` instead of bare `param`
  return "any";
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

function analyzeFields(shape: Record<string, z.$ZodType>, reg?: SchemaRegistry): FieldInfo[] {
  return Object.entries(shape).map(([name, schema]) => {
    const wrappers = readWrappers(schema);
    return {
      name,
      isOptional: wrappers.optional,
      isArray: isArrayType(schema),
      typeAnnotation: resolveTypeAnnotation(schema, reg),
      ...(wrappers.defaultJson !== undefined ? { defaultJson: wrappers.defaultJson } : {}),
    };
  });
}

/** A prop name as signatures print it: quoted when it is not an identifier. */
export function key(name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name);
}

export function buildSignature(componentName: string, fields: FieldInfo[]): string {
  const params = fields.map((f) => {
    if (f.typeAnnotation) {
      const dflt = f.defaultJson !== undefined ? ` = ${f.defaultJson}` : "";
      return f.isOptional
        ? `${key(f.name)}?: ${f.typeAnnotation}${dflt}`
        : `${key(f.name)}: ${f.typeAnnotation}${dflt}`;
    }
    if (f.isArray) {
      return f.isOptional ? `[${key(f.name)}]?` : `[${key(f.name)}]`;
    }
    return f.isOptional ? `${key(f.name)}?` : key(f.name);
  });
  return `${componentName}(${params.join(", ")})`;
}

/**
 * Prompt signature of a component, function or action: `Name(a: T, b?: U)`,
 * plus ` → R` when it declares a return type. Key order is the positional order.
 */
export function schemaSignature(
  name: string,
  params: z.$ZodObject,
  returns?: z.$ZodType,
  reg?: SchemaRegistry,
  call = false,
): string {
  inlineNamedTypes = call;
  try {
    const signature = buildSignature(name, analyzeFields(params._zod.def.shape, reg));
    const type = returns && resolveTypeAnnotation(returns, reg);
    return type ? `${signature} → ${type}` : signature;
  } finally {
    inlineNamedTypes = false;
  }
}
