import type {
  EvaluationContext,
  ParseResult,
  QueryManager,
  QuerySnapshot,
  Store,
} from "@openuidev/lang-core";
import type { DefaultValueRequest, TriggerAction } from "@openuidev/lang-core/runtime";
import type { InjectionKey, MaybeRefOrGetter, Ref } from "vue";
import { inject, onMounted, provide, toValue, watch } from "vue";
import type { Library, RenderNodeResult } from "./library.js";

// ─── OpenUI context ───

/**
 * Shared context provided by <Renderer /> to all rendered components. One object for the
 * Renderer's life: members that change (evaluationContext, queryManager) are getters
 * over the current value, and the refs are live.
 */
export interface OpenUIContextValue {
  /** The active component library (schema + renderers). */
  readonly library: Library;

  /** Render any value (element, array, primitive) into VNodes. */
  renderNode: (value: unknown) => RenderNodeResult;

  /**
   * Trigger an action. Accepts either:
   * - ActionPlan (v0.5): runs steps sequentially (Run, Set, Reset, ToAssistant, OpenUrl, custom)
   * - Legacy action config (v0.1): { type?: string, params?: Record<string, any> }
   * - Nothing: fires ContinueConversation with the label
   */
  triggerAction: TriggerAction;

  /** Whether the LLM is streaming (or the response bundle is not ready): interactions are off. */
  isStreaming: Readonly<Ref<boolean>>;

  /** Whether any Query is currently fetching data. */
  isQueryLoading: Readonly<Ref<boolean>>;

  /** Reactive binding store for $variables and form data. */
  readonly store: Store;

  /** Bumped on every store or query notification. Read it in a render to follow both. */
  epoch: Readonly<Ref<number>>;

  /** The store's current snapshot. Reading it in a render re-renders on every store change. */
  storeSnapshot: Readonly<Ref<Record<string, unknown>>>;

  /** The query manager's current snapshot (results, loading, errors). */
  querySnapshot: Readonly<Ref<QuerySnapshot>>;

  /** AST evaluation context used by runtime expression evaluation. */
  readonly evaluationContext: EvaluationContext;

  /** Get a field value (tracked). Top-level for $bindings, nested under formName for form fields. */
  getFieldValue: (formName: string | undefined, name: string) => any;

  /**
   * Set a form field value.
   *
   * @param formName  The form's name prop
   * @param componentType  The component type (e.g. "Input", "Select") — optional
   * @param name  The field's name prop
   * @param value  The new value
   * @param shouldTriggerSaveCallback  When true, persists state via onStateUpdate.
   */
  setFieldValue: (
    formName: string | undefined,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean,
  ) => void;

  /**
   * Persist a component's default value: the runtime writes it once streaming finishes, when
   * the field has no value (see useSetDefaultValue).
   */
  applyDefault: (request: DefaultValueRequest) => void;

  /** The current parse result. */
  getParseResult: () => ParseResult | null;

  /** The query manager running this program's queries. */
  readonly queryManager: QueryManager;
}

const OPENUI_CONTEXT_KEY: InjectionKey<OpenUIContextValue> = Symbol("openui-context");
const FORM_NAME_CONTEXT_KEY: InjectionKey<Ref<string | undefined>> = Symbol("openui-form-name");

// ─── Context providers ───

export function provideOpenUIContext(value: OpenUIContextValue): void {
  provide(OPENUI_CONTEXT_KEY, value);
}

export function provideFormName(formName: Ref<string | undefined>): void {
  provide(FORM_NAME_CONTEXT_KEY, formName);
}

// ─── Context consumers (composables) ───

/** Access the full OpenUI context. Throws if used outside a <Renderer />. */
export function useOpenUI(): OpenUIContextValue {
  // null default: outside a Renderer the error below is the first message, not Vue's
  // "injection not found" warning
  const ctx = inject(OPENUI_CONTEXT_KEY, null);
  if (!ctx) {
    throw new Error("useOpenUI must be used within a <Renderer /> component.");
  }
  return ctx;
}

/** Get the renderNode function for rendering child values into VNodes. */
export function useRenderNode() {
  return useOpenUI().renderNode;
}

/** Get the triggerAction function for firing structured action events. */
export function useTriggerAction() {
  return useOpenUI().triggerAction;
}

/** Whether the LLM is streaming. Use as `isStreaming.value`. The Renderer's own ref. */
export function useIsStreaming(): Readonly<Ref<boolean>> {
  return useOpenUI().isStreaming;
}

/** Whether any Query is currently fetching data. */
export function useIsQueryLoading(): Readonly<Ref<boolean>> {
  return useOpenUI().isQueryLoading;
}

/** Get a form field value from the form state context. */
export function useGetFieldValue() {
  return useOpenUI().getFieldValue;
}

/** Get the setFieldValue function for updating form field values. */
export function useSetFieldValue() {
  return useOpenUI().setFieldValue;
}

/**
 * Get the current form name (set by the nearest parent Form component).
 * Returns a ref that may be undefined if not inside a Form.
 */
export function useFormName(): Ref<string | undefined> | undefined {
  return inject(FORM_NAME_CONTEXT_KEY, undefined);
}

// ─── Default value helper ───

/**
 * Persists a component's default value into form state once streaming finishes, when the
 * field has no value yet (react-lang `useSetDefaultValue`). Pass getters or refs to follow
 * prop changes. Runs whenever an argument, the field's value or the streaming flag changes;
 * the runtime decides whether to write.
 */
export function useSetDefaultValue({
  formName,
  componentType,
  name,
  defaultValue,
  shouldTriggerSaveCallback = false,
}: {
  formName?: MaybeRefOrGetter<string | undefined>;
  componentType?: string;
  name: MaybeRefOrGetter<string>;
  defaultValue: MaybeRefOrGetter<unknown>;
  shouldTriggerSaveCallback?: boolean;
}): void {
  const ctx = useOpenUI();
  const current = (): DefaultValueRequest => {
    const form = toValue(formName);
    const field = toValue(name);
    return {
      formName: form,
      componentType,
      name: field,
      existingValue: ctx.getFieldValue(form, field),
      defaultValue: toValue(defaultValue),
      shouldTriggerSaveCallback,
    };
  };
  // An effect, as React's: after the component mounted, then whenever an input changes.
  onMounted(() => ctx.applyDefault(current()));
  watch(
    [
      () => toValue(formName),
      () => toValue(name),
      () => toValue(defaultValue),
      () => ctx.getFieldValue(toValue(formName), toValue(name)),
      ctx.isStreaming,
    ],
    () => ctx.applyDefault(current()),
    { flush: "post" },
  );
}
