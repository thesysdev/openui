// Helpers shared by the SDK's agent tools: dashboards and search.

/** A tool input property: always a required string. */
export type StringProperty = { type: "string"; description: string };

/** JSON Schema that is also a Standard Schema (`~standard` is non-enumerable), so SDKs taking either accept it. */
export type ToolSchema = {
  type: "object";
  properties: Record<string, StringProperty>;
  required: string[];
  additionalProperties: false;
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) =>
      | { readonly value: Record<string, unknown>; readonly issues?: undefined }
      | {
          readonly issues: ReadonlyArray<{
            readonly message: string;
            readonly path?: ReadonlyArray<PropertyKey>;
          }>;
        };
    readonly types?: {
      readonly input: Record<string, unknown>;
      readonly output: Record<string, unknown>;
    };
    readonly jsonSchema: {
      readonly input: (options: { readonly target: string }) => Record<string, unknown>;
      readonly output: (options: { readonly target: string }) => Record<string, unknown>;
    };
  };
};

export const stringProperty = (description: string): StringProperty => ({
  type: "string",
  description,
});

/** The required keys `input` lacks. */
export function missing(input: Record<string, unknown>, keys: string[]): string[] {
  return keys.filter((key) => typeof input[key] !== "string" || !(input[key] as string).trim());
}

/** Every property is a required string. */
function jsonSchema(properties: Record<string, StringProperty>) {
  return {
    type: "object" as const,
    properties,
    required: Object.keys(properties),
    additionalProperties: false as const,
  };
}

/** The JSON Schema plus a hidden `~standard`: Standard Schema SDKs find it, `JSON.stringify` skips it. */
export function dualSchema(properties: Record<string, StringProperty>): ToolSchema {
  const schema = jsonSchema(properties);
  Object.defineProperty(schema, "~standard", {
    enumerable: false,
    value: {
      version: 1,
      vendor: "openui",
      validate(value: unknown) {
        const input = (value ?? {}) as Record<string, unknown>;
        const keys = missing(input, schema.required);
        return keys.length
          ? { issues: keys.map((key) => ({ message: `${key} is required.`, path: [key] })) }
          : { value: input };
      },
      jsonSchema: {
        input: () => jsonSchema(properties),
        output: () => jsonSchema(properties),
      },
    },
  });
  return schema as ToolSchema;
}

/** The framework's abort signal, whatever it calls it. */
function signalOf(callContext: unknown): AbortSignal | undefined {
  if (typeof callContext !== "object" || callContext === null) return undefined;
  const { abortSignal, signal } = callContext as { abortSignal?: unknown; signal?: unknown };
  const found = abortSignal ?? signal;
  return found instanceof AbortSignal ? found : undefined;
}

/** Aborts when either signal does. */
function either(a?: AbortSignal, b?: AbortSignal): AbortSignal | undefined {
  if (!a || !b) return a ?? b;
  const controller = new AbortController();
  for (const signal of [a, b]) {
    if (signal.aborted) controller.abort(signal.reason);
    else signal.addEventListener("abort", () => controller.abort(signal.reason), { once: true });
  }
  return controller.signal;
}

/** The signal for one call: the tools' own, and the framework's from `callContext`. */
export const callSignal = (own: AbortSignal | undefined, callContext: unknown) =>
  either(own, signalOf(callContext));
