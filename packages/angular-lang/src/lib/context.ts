import {
  afterRenderEffect,
  computed,
  inject,
  isDevMode,
  linkedSignal,
  signal,
  untracked,
  type Signal,
  type WritableSignal,
} from "@angular/core";
import {
  resolveStateField,
  type EvaluationContext,
  type InferStateFieldValue,
  type ParseResult,
  type QueryManager,
  type StateField,
  type Store,
} from "@openuidev/lang-core";
import type {
  DefaultValueRequest,
  RendererRuntime,
  TriggerAction,
} from "@openuidev/lang-core/runtime";
import { assertInjectionContext } from "./assert-injection-context";
import type { Library } from "./library";
import type { RendererRuntimeBinding } from "./renderer-runtime";
import { OPENUI_CONTEXT, OPENUI_FORM_NAME, OPENUI_LIVE_FORM_NAME } from "./tokens";

/** A component's default value (react-lang useSetDefaultValue); the runtime decides the write. */
export type SetDefaultValueOptions = DefaultValueRequest;

/** A form name: a string, or a function returning one (a signal is read). */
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
   * Set (or clear with null) the render failure of `owner` (an error boundary); a failure is
   * ignored while streaming.
   * @internal Used by RenderNode's error boundaries; not part of the public API.
   */
  setRenderError?: RendererRuntime["setRenderError"];
  /** The current parse result. A function, so the context doesn't change on every parse. */
  getParseResult: () => ParseResult | null;
  readonly queryManager: QueryManager;
}

/** The deprecated setDefaultValue's defaults skipped while streaming, per Renderer context. */
interface DeferredDefaults {
  /** Hold `request` to write once streaming ends (or write it now when not streaming). */
  defer(request: DefaultValueRequest): void;
  /** Run `render` with `owner` as the element whose setDefaultValue calls `defer` records. */
  renderAs(owner: object, render: () => void): void;
  /** Drop the defaults `owner` deferred: its element is destroyed. */
  drop(owner: object): void;
}
const deferredDefaultsOf = new WeakMap<object, DeferredDefaults>();

/** The context's deferred defaults, for the render node that renders its elements. */
export function deferredDefaults(context: object): DeferredDefaults | undefined {
  return deferredDefaultsOf.get(context);
}

/**
 * The context a Renderer provides, over its renderer runtime. Every member reads the current
 * runtime and view; each signal notifies only when what it reads changes identity (not on every
 * chunk). Members only called from handlers or read untracked read `untracked(view)` directly.
 * Components render only once there is a library, so their members read a non-null view.
 */
export function createOpenUiContext(
  message: RendererRuntimeBinding,
  library: Signal<Library | null>,
): OpenUiContextValue {
  const { runtime, view, tree, epoch } = message;
  const current = () => untracked(view)!;
  const isStreaming = computed(() => view()?.isStreaming ?? false);
  const isQueryLoading = computed(() => tree()?.isQueryLoading ?? false);
  const store = computed(() => view()?.store);
  const storeSnapshot = computed(() => {
    epoch();
    return store()?.getSnapshot() ?? {};
  });
  const revision = computed(() => ({ epoch: epoch(), streaming: isStreaming() }), {
    equal: (a, b) => a.epoch === b.epoch && a.streaming === b.streaming,
  });

  // The deprecated setDefaultValue's calls skipped while streaming, the last per field. 0.4 wrote
  // them from the ngOnChanges that ran when streaming ended; 1.3 keeps the element's props, so
  // ngOnChanges does not run then, and they are written here instead, with the field's value then.
  // Each with the element that asked for it, dropped when that element is destroyed. All are
  // dropped when the runtime is replaced (a new library starts a new message).
  const pendingDefaults = new Map<string, { request: DefaultValueRequest; owner: object | null }>();
  let pendingRuntime = untracked(runtime);
  const dropIfReset = () => {
    const rt = untracked(runtime);
    if (rt === pendingRuntime) return;
    pendingDefaults.clear();
    pendingRuntime = rt;
  };
  let rendering: object | null = null;
  const writeDefault = (request: DefaultValueRequest) => {
    const existingValue = current().getFieldValue(request.formName, request.name);
    current().applyDefault({ ...request, existingValue });
  };
  afterRenderEffect(() => {
    runtime();
    dropIfReset();
    if (isStreaming() || !pendingDefaults.size) return;
    const requests = [...pendingDefaults.values()].map(({ request }) => request);
    pendingDefaults.clear();
    untracked(() => requests.forEach(writeDefault));
  });

  const context: OpenUiContextValue = {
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
      current().triggerAction(userMessage, formNameOf(formName), action),
    getFieldValue: (formName, name) => {
      storeSnapshot();
      return view()!.getFieldValue(formNameOf(formName), name);
    },
    setFieldValue: (formName, componentType, name, value, shouldTriggerSaveCallback) =>
      current().setFieldValue(
        formNameOf(formName),
        componentType,
        name,
        value,
        shouldTriggerSaveCallback,
      ),
    applyDefault: (request) => view()!.applyDefault(request),
    get store() {
      return untracked(store)!;
    },
    get evaluationContext() {
      return current().evaluationContext;
    },
    setRenderError: (owner, failure) => untracked(runtime)?.setRenderError(owner, failure),
    getParseResult: () => untracked(runtime)?.getParseResult() ?? null,
    get queryManager() {
      return current().queryManager;
    },
  };
  deferredDefaultsOf.set(context, {
    defer(request) {
      if (!untracked(isStreaming)) return writeDefault(request);
      dropIfReset();
      const key = JSON.stringify([request.formName, request.name]);
      pendingDefaults.set(key, { request, owner: rendering });
    },
    renderAs(owner, render) {
      const outer = rendering;
      rendering = owner;
      try {
        render();
      } finally {
        rendering = outer;
      }
    },
    drop(owner) {
      for (const [key, pending] of pendingDefaults) {
        if (pending.owner === owner) pendingDefaults.delete(key);
      }
    },
  });
  return context;
}

const NO_FORM: Signal<string | undefined> = signal(undefined).asReadonly();

/**
 * The nearest Renderer's context. In development, a call outside a component rendered by
 * `<openui-renderer>` throws an error naming `helper` (instead of Angular's NG0201).
 */
export function injectRendererContext(helper: string): OpenUiContextValue {
  if (!isDevMode()) return inject(OPENUI_CONTEXT);
  const context = inject(OPENUI_CONTEXT, { optional: true });
  if (!context) {
    throw new Error(
      `[openui] ${helper}() found no OpenUI context: call it in a component rendered by ` +
        "<openui-renderer> (or by an <openui-render-node> inside one).",
    );
  }
  return context;
}

export function injectOpenUiContext(): OpenUiContextValue {
  assertInjectionContext(injectOpenUiContext);
  return injectRendererContext("injectOpenUiContext");
}

/**
 * @deprecated Kept from 0.4; it returns its argument unchanged. Render children with
 * `<openui-render-node [value]>`.
 */
export function injectRenderNode(): OpenUiContextValue["renderNode"] {
  assertInjectionContext(injectRenderNode);
  return injectRendererContext("injectRenderNode").renderNode;
}

export function injectTriggerAction(): OpenUiContextValue["triggerAction"] {
  assertInjectionContext(injectTriggerAction);
  return injectRendererContext("injectTriggerAction").triggerAction;
}

export function injectIsStreaming(): Signal<boolean> {
  assertInjectionContext(injectIsStreaming);
  const context = injectRendererContext("injectIsStreaming");
  return computed(() => context.isStreaming);
}

export function injectIsQueryLoading(): Signal<boolean> {
  assertInjectionContext(injectIsQueryLoading);
  const context = injectRendererContext("injectIsQueryLoading");
  return computed(() => context.isQueryLoading);
}

export function injectGetFieldValue(): OpenUiContextValue["getFieldValue"] {
  assertInjectionContext(injectGetFieldValue);
  return injectRendererContext("injectGetFieldValue").getFieldValue;
}

export function injectSetFieldValue(): OpenUiContextValue["setFieldValue"] {
  assertInjectionContext(injectSetFieldValue);
  return injectRendererContext("injectSetFieldValue").setFieldValue;
}

/**
 * The binding store. Its reads follow the store (signals), so a template or `computed` that
 * calls `get` or `getSnapshot` updates when the store changes, whatever its change detection.
 */
export function injectStore(): Store {
  assertInjectionContext(injectStore);
  const { store, storeSnapshot } = injectRendererContext("injectStore");
  return {
    ...store,
    get: (name) => (storeSnapshot(), store.get(name)),
    getSnapshot: () => (storeSnapshot(), store.getSnapshot()),
  };
}

export function injectEvaluationContext(): EvaluationContext {
  assertInjectionContext(injectEvaluationContext);
  return injectRendererContext("injectEvaluationContext").evaluationContext;
}

/**
 * The enclosing Form's name when the component is created (undefined outside a form), as 0.4.
 * `injectStateField` follows the name as it changes (a streamed name grows).
 */
export function injectFormName(): string | undefined {
  assertInjectionContext(injectFormName);
  return untracked(injectFormNameSignal());
}

/**
 * Internal: the enclosing Form's name as a signal. An `OPENUI_FORM_NAME` the app provides itself
 * (0.4: a string) wins over an outer form's live name.
 */
export function injectFormNameSignal(): Signal<string | undefined> {
  const live = inject(OPENUI_LIVE_FORM_NAME, { optional: true });
  const plain = inject(OPENUI_FORM_NAME, { optional: true });
  if (live && (plain === null || live.issued.has(plain))) return live.name;
  return plain === null ? NO_FORM : signal(plain).asReadonly();
}

/** The field `injectStateField` resolves: its name and its prop value (a `$binding` or a value). */
export interface StateFieldOptions<T = unknown> {
  name: string;
  value?: T;
}

/** What `injectStateField` returns: the field's name and its value as a writable signal. */
export interface InjectedStateField<T> {
  readonly name: Signal<string>;
  /** Reads the store; `set` and `update` write through the store's `setValue`. */
  readonly value: WritableSignal<T>;
  /** Whether the value is bound to a `$variable` (otherwise it is a form field). */
  readonly isReactive: Signal<boolean>;
}

/**
 * react-lang `useStateField`, from a reactive getter (like `injectSetDefaultValue`):
 * `injectStateField(() => ({ name: this.props().name, value: this.props().value }))`. A `$binding`
 * value reads and writes the store; anything else is a field of the enclosing form. `value` is a
 * writable signal that follows the store, the props and the form name, so
 * `[(ngModel)]="field.value"` or a control's `[(value)]` binds it both ways.
 */
export function injectStateField<T = unknown>(
  options: () => StateFieldOptions<T>,
): InjectedStateField<InferStateFieldValue<T>> {
  assertInjectionContext(injectStateField);
  type V = InferStateFieldValue<T>;
  const context = injectRendererContext("injectStateField");
  const formName = injectFormNameSignal();
  const resolve = (): StateField<V> => {
    const { name, value } = options();
    const form = formName();
    return resolveStateField<V>(
      name,
      value,
      context.store,
      context.evaluationContext,
      (fieldName) => context.getFieldValue(form, fieldName),
      (fieldName, next) => context.setFieldValue(form, undefined, fieldName, next),
    );
  };
  // A real writable signal whose value is the store's: it re-derives from the store snapshot,
  // the props and the form name. Its writes go to the store's setValue instead of a local copy
  // (as ngxtension's linkedQueryParam and injectLocalStorage do); the store's notification then
  // re-runs the source, so the signal shows exactly what the store holds.
  const value = linkedSignal<V>(() => {
    context.storeSnapshot();
    return resolve().value;
  });
  value.set = (next: V) => untracked(resolve).setValue(next);
  value.update = (fn: (current: V) => V) => value.set(fn(untracked(value)));
  return {
    name: computed(() => options().name),
    value,
    isReactive: computed(() => resolve().isReactive),
  };
}

/**
 * react-lang `useSetDefaultValue`: persists a default value once streaming finishes, unless the
 * user already set one (the runtime decides). `options` runs in an after-render effect (never
 * during a server render), so it re-runs when the streaming state or any signal it reads (props,
 * form name, the field's current value) changes.
 */
export function injectSetDefaultValue(options: () => SetDefaultValueOptions): void {
  assertInjectionContext(injectSetDefaultValue);
  const context = injectRendererContext("injectSetDefaultValue");
  afterRenderEffect(() => context.applyDefault(options()));
}

let warnedDeprecated = false;

/**
 * @deprecated Use `injectSetDefaultValue(() => options)`, or `OpenUiContextValue.applyDefault`
 * for a one-off call. Kept from 0.4 for one minor.
 *
 * Writes `defaultValue` when `existingValue` is undefined and `isStreaming` is not true, through
 * `context` (the injected context when null, so call it in an injection context).
 *
 * A call made while streaming, through a Renderer's context, writes its default once streaming
 * ends, unless the field has a value then. 0.4 wrote it from the `ngOnChanges` that ran when
 * streaming ended; in 1.3 that does not run (the element's props keep their identity). In
 * development the first call logs a deprecation warning.
 */
export function setDefaultValue(
  options: Omit<SetDefaultValueOptions, "formName"> & {
    /** The form name, or a signal of one (read here). */
    formName?: FormNameArg;
    isStreaming?: boolean;
  },
  context: {
    setFieldValue: (
      formName: string | undefined,
      componentType: string | undefined,
      name: string,
      value: unknown,
      shouldTriggerSaveCallback?: boolean,
    ) => void;
  } | null = null,
): void {
  const resolvedContext = context ?? injectRendererContext("setDefaultValue");
  if (!warnedDeprecated && isDevMode()) {
    warnedDeprecated = true;
    console.warn(
      "[openui] setDefaultValue is deprecated and will be removed in a future minor; it still " +
        "writes its default, after streaming ends. Call injectSetDefaultValue(() => ({ formName, " +
        "componentType, name, existingValue, defaultValue })) in the constructor instead.",
    );
  }
  const defer = deferredDefaultsOf.get(resolvedContext)?.defer;
  if (options.isStreaming && defer && options.defaultValue !== undefined) {
    defer({
      formName: formNameOf(options.formName),
      componentType: options.componentType,
      name: options.name,
      existingValue: options.existingValue,
      defaultValue: options.defaultValue,
      shouldTriggerSaveCallback: options.shouldTriggerSaveCallback,
    });
    return;
  }
  if (
    !options.isStreaming &&
    options.existingValue === undefined &&
    options.defaultValue !== undefined
  ) {
    resolvedContext.setFieldValue(
      formNameOf(options.formName),
      options.componentType,
      options.name,
      options.defaultValue,
      options.shouldTriggerSaveCallback ?? false,
    );
  }
}
