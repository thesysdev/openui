import type {
  ActionPlan,
  EvaluationContext,
  ParseResult,
  QueryManager,
  QuerySnapshot,
  Store,
} from "@openuidev/lang-core";
import type { ActionConfig } from "@openuidev/lang-core/runtime";
import { getContext, setContext, untrack } from "svelte";
import type { Library } from "./library.js";
import { findRendererRuntime, type RendererRuntimeBinding } from "./runtime.svelte.js";

// ─── OpenUI context ───

/** A value, or a getter for it (pass getters for props so the latest value is read). */
export type MaybeGetter<T> = T | (() => T);

/**
 * A form name as the context methods accept it: the name, or a getter for it.
 * The context reads a getter when it is called.
 */
export type FormNameArg = MaybeGetter<string | undefined>;

/**
 * Shared context provided by <Renderer /> to all rendered components.
 * Properties are live getters: read them where you need them (`ui.isStreaming` in markup,
 * `$derived` or `$effect`) rather than copying or destructuring them at init.
 *
 * Note: `renderNode` is passed as a snippet prop, NOT via context.
 */
export interface OpenUIContextValue {
  /** The active component library (schema + renderers). */
  readonly library: Library;

  /**
   * Trigger an action. Accepts either:
   * - ActionPlan (v0.5): runs steps sequentially (Run, Set, Reset, ToAssistant, OpenUrl, custom)
   * - Legacy action config (v0.1): `{ type?, params? }`
   * - Nothing: fires ContinueConversation with the label
   */
  triggerAction: (
    userMessage: string,
    formName?: FormNameArg,
    action?: ActionPlan | ActionConfig,
  ) => void | Promise<void>;

  /** Whether the LLM is currently streaming content (or a framed response is incomplete). */
  readonly isStreaming: boolean;

  /** Whether any Query is currently fetching data. */
  readonly isQueryLoading: boolean;

  /** The nearest Form's name (undefined outside a Form). `getOpenUIContext()` fills it in. */
  readonly formName?: string;

  /** Get a field value. Top-level for $bindings, nested under formName for form fields. */
  getFieldValue: (formName: FormNameArg, name: string) => any;

  /**
   * Set a form field value, stored as `{ value, componentType }`.
   *
   * @param shouldTriggerSaveCallback  When true (default), also calls onStateUpdate.
   */
  setFieldValue: (
    formName: FormNameArg,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean,
  ) => void;

  /** Binding store for $variables and form data. Not reactive: read `storeSnapshot` to track it. */
  readonly store: Store;

  /** The store's current snapshot; reading it tracks every store change. */
  readonly storeSnapshot: Record<string, unknown>;

  /** The query manager's current snapshot; reading it tracks every query or mutation result. */
  readonly querySnapshot: QuerySnapshot;

  /** AST evaluation context used by runtime expression evaluation. */
  readonly evaluationContext: EvaluationContext;

  /** The current parse result. */
  getParseResult: () => ParseResult | null;

  /** The query manager running this program's queries. */
  readonly queryManager: QueryManager;
}

const OPENUI_CONTEXT_KEY = Symbol("openui-context");
const FORM_NAME_CONTEXT_KEY = Symbol("openui-form-name");

// ─── Context setters ───

export function setOpenUIContext(value: OpenUIContextValue): void {
  setContext(OPENUI_CONTEXT_KEY, value);
}

/**
 * Give child components a form name. Pass a getter (`() => props.name`) so children
 * see the current name when the prop changes; a plain string is fixed.
 */
export function setFormNameContext(formName: FormNameArg): void {
  setContext(FORM_NAME_CONTEXT_KEY, () => read(formName));
}

// ─── Context getters ───

/**
 * The OpenUI context for this component: `const ui = getOpenUIContext()`, then read
 * `ui.isStreaming`, `ui.formName`, ... where you need them (each read is live).
 * Throws if used outside a <Renderer />.
 */
export function getOpenUIContext(): OpenUIContextValue {
  const ctx = getContext<OpenUIContextValue | undefined>(OPENUI_CONTEXT_KEY);
  if (!ctx) {
    throw new Error("getOpenUIContext must be used within a <Renderer /> component.");
  }
  // The Renderer's context with this component's form name, as own members so a spread keeps them
  return Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(ctx),
      formName: { get: formNameGetter(), enumerable: true },
    },
  ) as OpenUIContextValue;
}

/**
 * Get the triggerAction function for firing structured action events.
 */
export function getTriggerAction() {
  return getOpenUIContext().triggerAction;
}

/**
 * Returns a getter for the streaming state.
 * Use as: `const isStreaming = getIsStreaming(); ... disabled={isStreaming()}`
 */
export function getIsStreaming(): () => boolean {
  const ctx = getOpenUIContext();
  return () => ctx.isStreaming;
}

/**
 * Get a form field value from the form state context.
 */
export function getGetFieldValue() {
  return getOpenUIContext().getFieldValue;
}

/**
 * Get the setFieldValue function for updating form field values.
 */
export function getSetFieldValue() {
  return getOpenUIContext().setFieldValue;
}

/**
 * The current form name (set by the nearest parent Form component), or undefined outside a
 * Form. Read once: use `getOpenUIContext().formName` for the live value.
 */
export function getFormName(): string | undefined {
  return formNameGetter()();
}

/** A getter for the nearest Form's name. */
export function formNameGetter(): () => string | undefined {
  return (
    getContext<(() => string | undefined) | undefined>(FORM_NAME_CONTEXT_KEY) ?? (() => undefined)
  );
}

// ─── Default value helper ───

/** Reads a value given as a plain value or a getter. */
export function read<T>(value: MaybeGetter<T>): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

/**
 * Persists a component's default/initial value into form state once streaming
 * finishes — but only if the user hasn't already set a value.
 *
 * Pass getters for props (`name: () => props.name`) so values that stream in later are used.
 */
export function useSetDefaultValue({
  formName,
  componentType,
  name,
  defaultValue,
  shouldTriggerSaveCallback = false,
}: {
  formName?: FormNameArg;
  componentType?: string;
  name: MaybeGetter<string>;
  defaultValue: MaybeGetter<unknown>;
  shouldTriggerSaveCallback?: boolean;
}): void {
  const ctx = getOpenUIContext();
  const message = findRendererRuntime();

  // Under a context built without a Renderer: write through its setFieldValue, as in 0.4
  if (!message) {
    $effect(() => {
      const form = read(formName);
      const field = read(name);
      const value = read(defaultValue);
      if (!ctx.isStreaming && ctx.getFieldValue(form, field) === undefined && value !== undefined) {
        ctx.setFieldValue(form, componentType, field, value, shouldTriggerSaveCallback);
      }
    });
    return;
  }

  // The runtime decides whether to write (never while streaming, only over undefined); this
  // effect re-runs when any input changes, as react-lang's useEffect dependencies do.
  $effect(() => {
    const form = read(formName);
    const field = read(name);
    message.view.applyDefault({
      formName: form,
      componentType,
      name: field,
      existingValue: ctx.getFieldValue(form, field),
      defaultValue: read(defaultValue),
      shouldTriggerSaveCallback,
    });
  });
}

// ─── The context a Renderer provides ───

/**
 * The context value over one renderer runtime; every field reads the current view. A form name
 * may be a getter.
 */
export function createOpenUIContext(
  message: RendererRuntimeBinding,
  library: () => Library,
): OpenUIContextValue {
  return {
    get library() {
      return library();
    },
    // Handlers call these: they read the current view without tracking it.
    triggerAction: (userMessage, formName, action) =>
      untrack(() => message.view).triggerAction(userMessage, read(formName), action),
    get isStreaming() {
      return message.view.isStreaming;
    },
    get isQueryLoading() {
      return message.tree.isQueryLoading;
    },
    getFieldValue: (formName, name) => {
      // Track store changes: the runtime's store is not reactive
      void message.storeSnapshot;
      return message.view.getFieldValue(read(formName), name);
    },
    // As in react-lang: every store write fires onStateUpdate through the store listener, and
    // shouldTriggerSaveCallback = true fires it once more.
    setFieldValue: (formName, componentType, name, value, shouldTriggerSaveCallback) =>
      untrack(() => message.view).setFieldValue(
        read(formName),
        componentType,
        name,
        value,
        shouldTriggerSaveCallback,
      ),
    get store() {
      return message.view.store;
    },
    get storeSnapshot() {
      return message.storeSnapshot;
    },
    get querySnapshot() {
      return message.querySnapshot;
    },
    get evaluationContext() {
      return message.view.evaluationContext;
    },
    getParseResult: () => message.runtime.getParseResult(),
    get queryManager() {
      return message.view.queryManager;
    },
  };
}
