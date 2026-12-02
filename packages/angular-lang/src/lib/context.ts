import { afterRenderEffect, computed, inject, signal, untracked, type Signal } from "@angular/core";
import {
  resolveStateField,
  type EvaluationContext,
  type InferStateFieldValue,
  type OpenUIError,
  type ParseResult,
  type QueryManager,
  type StateField,
  type Store,
} from "@openuidev/lang-core";
import type { DefaultValueRequest, TriggerAction } from "@openuidev/lang-core/runtime";
import type { Library } from "./library";
import type { MessageRuntimeRef } from "./message-runtime";
import { OPENUI_CONTEXT, OPENUI_FORM_NAME } from "./tokens";

/** A component's default value (react-lang useSetDefaultValue); the runtime decides the write. */
export type SetDefaultValueOptions = DefaultValueRequest;

/**
 * A form name: a string, or the signal `injectFormName()` returns (0.4 code passed its result on
 * as the name; the signal is read).
 */
export type FormNameArg = string | undefined | (() => string | undefined);

function formNameOf(formName: FormNameArg): string | undefined {
  return typeof formName === "function" ? formName() : formName;
}

/**
 * What components read from the nearest Renderer (react-lang OpenUIContextValue). `library`,
 * `isStreaming` and `isQueryLoading` read signals, so templates reading them update on their own.
 */
export interface OpenUiContextValue {
  readonly library: Library | null;
  readonly isStreaming: boolean;
  readonly isQueryLoading: boolean;
  /** The store snapshot as a signal: read it to re-run when any state changes. */
  readonly storeSnapshot: Signal<Record<string, unknown>>;
  /** A new value whenever state, query results or streaming change (React's context change). */
  readonly revision: Signal<unknown>;
  /** Returns its argument unchanged (react-lang parity); nest children with `<openui-render-node [value]>`. */
  renderNode: (value: unknown) => unknown;
  triggerAction: (
    userMessage: string,
    formName?: FormNameArg,
    action?: Parameters<TriggerAction>[2],
  ) => ReturnType<TriggerAction>;
  /** Top level for `$bindings`, nested under `formName` for form fields. Tracks the store. */
  getFieldValue: (formName: FormNameArg, name: string) => unknown;
  setFieldValue: (
    formName: FormNameArg,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean,
  ) => void;
  /** The set-default rule: call from an effect whenever its inputs change. */
  applyDefault: (request: DefaultValueRequest) => void;
  readonly store: Store;
  readonly evaluationContext: EvaluationContext;
  /**
   * Report a render error of `owner` (an error boundary); ignored while streaming.
   * @internal Used by RenderNode's error boundaries; not part of the public API.
   */
  reportError?: (error: OpenUIError, owner: object) => void;
  /**
   * `owner` rendered again, or unmounted: its render error is resolved.
   * @internal Used by RenderNode's error boundaries; not part of the public API.
   */
  clearError?: (owner: object) => void;
  /** The current parse result. A function, so the context doesn't change on every parse. */
  getParseResult: () => ParseResult | null;
  readonly queryManager: QueryManager;
}

/**
 * The context a Renderer provides, over its message runtime. Every member reads the current
 * view; each signal notifies only when what it reads changes identity (not on every chunk).
 */
export function createOpenUiContext(message: MessageRuntimeRef): OpenUiContextValue {
  const { runtime, view, tree, epoch } = message;
  const library = computed(() => view().library as Library);
  const isStreaming = computed(() => view().isStreaming);
  const isQueryLoading = computed(() => tree().isQueryLoading);
  const store = computed(() => view().store);
  const queryManager = computed(() => view().queryManager);
  const evaluationContext = computed(() => view().evaluationContext);
  const triggerAction = computed(() => view().triggerAction);
  const getFieldValue = computed(() => view().getFieldValue);
  const setFieldValue = computed(() => view().setFieldValue);
  const applyDefault = computed(() => view().applyDefault);
  const storeSnapshot = computed(() => {
    epoch();
    return store().getSnapshot();
  });
  const revision = computed(() => ({ epoch: epoch(), streaming: isStreaming() }), {
    equal: (a, b) => a.epoch === b.epoch && a.streaming === b.streaming,
  });

  return {
    get library() {
      return library();
    },
    get isStreaming() {
      return isStreaming();
    },
    get isQueryLoading() {
      return isQueryLoading();
    },
    storeSnapshot,
    revision,
    renderNode: (value) => value,
    triggerAction: (userMessage, formName, action) =>
      untracked(triggerAction)(userMessage, formNameOf(formName), action),
    getFieldValue: (formName, name) => {
      storeSnapshot();
      return getFieldValue()(formNameOf(formName), name);
    },
    setFieldValue: (formName, componentType, name, value, shouldTriggerSaveCallback) =>
      untracked(setFieldValue)(
        formNameOf(formName),
        componentType,
        name,
        value,
        shouldTriggerSaveCallback,
      ),
    applyDefault: (request) => applyDefault()(request),
    get store() {
      return untracked(store);
    },
    get evaluationContext() {
      return untracked(evaluationContext);
    },
    reportError: (error, owner) => runtime.reportRenderError(error, owner),
    clearError: (owner) => runtime.clearRenderError(owner),
    getParseResult: () => untracked(view).getParseResult(),
    get queryManager() {
      return untracked(queryManager);
    },
  };
}

const NO_FORM: Signal<string | undefined> = signal(undefined).asReadonly();

export function injectOpenUiContext(): OpenUiContextValue {
  return inject(OPENUI_CONTEXT);
}

export function injectRenderNode(): OpenUiContextValue["renderNode"] {
  return injectOpenUiContext().renderNode;
}

export function injectTriggerAction(): OpenUiContextValue["triggerAction"] {
  return injectOpenUiContext().triggerAction;
}

export function injectIsStreaming(): Signal<boolean> {
  const context = injectOpenUiContext();
  return computed(() => context.isStreaming);
}

export function injectIsQueryLoading(): Signal<boolean> {
  const context = injectOpenUiContext();
  return computed(() => context.isQueryLoading);
}

export function injectGetFieldValue(): OpenUiContextValue["getFieldValue"] {
  return injectOpenUiContext().getFieldValue;
}

export function injectSetFieldValue(): OpenUiContextValue["setFieldValue"] {
  return injectOpenUiContext().setFieldValue;
}

export function injectStore(): Store {
  return injectOpenUiContext().store;
}

export function injectEvaluationContext(): EvaluationContext {
  return injectOpenUiContext().evaluationContext;
}

/** The enclosing Form's name (undefined outside a form). */
export function injectFormName(): Signal<string | undefined> {
  return inject(OPENUI_FORM_NAME, { optional: true }) ?? NO_FORM;
}

/**
 * react-lang `useStateField`: returns `(name, value) => StateField`. A `$binding` value reads and
 * writes the store; anything else is a field of the enclosing form. Calls made in a template or
 * computed re-run when the store or the form name changes.
 */
export function injectStateField(): <T = unknown>(
  name: string,
  value?: T,
) => StateField<InferStateFieldValue<T>> {
  const context = injectOpenUiContext();
  const formName = injectFormName();
  return (name, value) => {
    context.storeSnapshot();
    const form = formName();
    return resolveStateField(
      name,
      value,
      context.store,
      context.evaluationContext,
      (field) => context.getFieldValue(form, field),
      (field, next) => context.setFieldValue(form, undefined, field, next),
    );
  };
}

/**
 * react-lang `useSetDefaultValue`: persists a default value once streaming finishes, unless the
 * user already set one (the runtime decides). `options` runs in an after-render effect (never
 * during a server render), so it re-runs when the streaming state or any signal it reads (props,
 * form name, the field's current value) changes.
 */
export function injectSetDefaultValue(options: () => SetDefaultValueOptions): void {
  const context = injectOpenUiContext();
  afterRenderEffect(() => context.applyDefault(options()));
}
