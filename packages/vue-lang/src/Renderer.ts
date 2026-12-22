import type {
  ElementNode,
  LibraryActionEvent,
  OpenUIError,
  ParseResult,
} from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import {
  computed,
  defineComponent,
  h,
  inject,
  markRaw,
  onErrorCaptured,
  provide,
  type Component,
  type ComputedRef,
  type InjectionKey,
  type PropType,
  type PublicProps,
  type VNode,
} from "vue";
import { provideOpenUIContext, type OpenUIContextValue } from "./context.js";
import type { Library } from "./library.js";
import { Button, Spinner, View } from "./parts.js";
import {
  ElementRenderer,
  NOTHING_PASSED_ON,
  PASSED_ON,
  renderDeep,
  SET_RENDER_ERROR,
  type OptionsComponent,
} from "./RenderNode.js";
import { useRendererRuntime } from "./useRendererRuntime.js";

export interface RendererQueryState {
  /** Whether any query is waiting for generation or fetching data. */
  isLoading: boolean;
  errors: OpenUIError[];
  /** Runs the failed queries again. */
  retry: () => void;
  /** Runs every query again, unless one is still loading. Undefined without a Query. */
  refresh?: () => void;
  isRetrying: boolean;
}

/**
 * Props accepted by the Renderer (and Renderer.Root). `RendererProps<typeof library>` types
 * `onAction`'s event by the library's custom actions; the default is `ActionEvent`.
 */
export interface RendererProps<L extends Library = Library> {
  /** Raw response: openui-lang code, or a stored message with protocol markers. */
  response: string | null;
  /** Component library from createLibrary(). */
  library: L;
  /** Whether the LLM is still streaming (form interactions disabled during streaming). */
  isStreaming?: boolean;
  /** Callback when a component triggers an action. Typed by the library's custom actions. */
  onAction?: (event: LibraryActionEvent<L>) => void;
  /** Called whenever the state changes, with the raw state map. Declared defaults do not call it. */
  onStateUpdate?: (state: Record<string, unknown>) => void;
  /** State to restore: `$`-prefixed keys are bindings, everything else is form state. */
  initialState?: Record<string, any>;
  /** Called whenever the parse result changes, with the raw (unevaluated) result. */
  onParseResult?: (result: ParseResult | null) => void;
  /** Tool provider for Query()/Mutation() calls: a function map or an MCP client. */
  toolProvider?: ToolProviderInput | null;
  /** Custom loading indicator (a component or a VNode). Defaults to a spinner. */
  queryLoader?: Component | VNode | null;
  /** Called with structured errors; [] when they are resolved. Without it, one console.error. */
  onError?: (errors: OpenUIError[]) => void;
}

const rendererProps = {
  response: { type: String as PropType<string | null>, default: null },
  library: { type: Object as PropType<Library>, required: true as const },
  isStreaming: { type: Boolean, default: false },
  onAction: Function as PropType<RendererProps["onAction"]>,
  onStateUpdate: Function as PropType<RendererProps["onStateUpdate"]>,
  initialState: Object as PropType<RendererProps["initialState"]>,
  onParseResult: Function as PropType<RendererProps["onParseResult"]>,
  toolProvider: Object as PropType<RendererProps["toolProvider"]>,
  queryLoader: [Object, Function] as PropType<RendererProps["queryLoader"]>,
  onError: Function as PropType<RendererProps["onError"]>,
};

interface RendererContextValue {
  root: ComputedRef<ElementNode | null>;
  query: ComputedRef<RendererQueryState>;
  loader: () => VNode;
}

const RENDERER_CONTEXT_KEY: InjectionKey<RendererContextValue> = Symbol("openui-renderer");

function useRendererContext(): RendererContextValue {
  const context = inject(RENDERER_CONTEXT_KEY, null);
  if (!context) {
    throw new Error("Renderer slots must be used within Renderer.Root or Renderer.");
  }
  return context;
}

/** Query loading, failures, retry and refresh of the nearest Renderer root. */
export function useRendererQuery(): ComputedRef<RendererQueryState> {
  return useRendererContext().query;
}

// A runtime is created for one library: a new library starts a new message (VNode keys are
// primitives, so each library gets a number).
const libraryKeys = new WeakMap<Library, number>();
let libraryCount = 0;
function libraryKey(library: Library): number {
  let key = libraryKeys.get(library);
  if (key === undefined) libraryKeys.set(library, (key = ++libraryCount));
  return key;
}

/** One message's runtime: provides the contexts and renders the default slot. */
const RendererMessage = defineComponent({
  name: "RendererMessage",
  props: rendererProps,
  setup(props, { slots }) {
    const { runtime, view, tree, epoch } = useRendererRuntime(props);

    const isStreaming = computed(() => view.value.isStreaming);
    const isQueryLoading = computed(() => tree.value.isQueryLoading);
    // One object for the Renderer's life; members of the view are read through getters. The view
    // keeps its identity while text streams in, so readers do not re-render on every chunk, as
    // react-lang's context does not change per chunk.
    const context: OpenUIContextValue = markRaw({
      library: props.library,
      renderNode: renderDeep,
      triggerAction: (...args: Parameters<OpenUIContextValue["triggerAction"]>) =>
        view.value.triggerAction(...args),
      isStreaming,
      isQueryLoading,
      get store() {
        return view.value.store;
      },
      epoch,
      storeSnapshot: computed(() => (void epoch.value, view.value.store.getSnapshot())),
      querySnapshot: computed(() => (void epoch.value, view.value.queryManager.getSnapshot())),
      get evaluationContext() {
        return view.value.evaluationContext;
      },
      getFieldValue: (formName: string | undefined, name: string) => {
        void epoch.value;
        return view.value.getFieldValue(formName, name);
      },
      setFieldValue: (...args: Parameters<OpenUIContextValue["setFieldValue"]>) =>
        view.value.setFieldValue(...args),
      applyDefault: (request) => view.value.applyDefault(request),
      getParseResult: () => runtime.getParseResult(),
      get queryManager() {
        return view.value.queryManager;
      },
    });
    provideOpenUIContext(context);
    provide(SET_RENDER_ERROR, (boundary, failure) => runtime.setRenderError(boundary, failure));
    const passedOn = { error: NOTHING_PASSED_ON as unknown };
    provide(PASSED_ON, passedOn);
    // Runs after every element boundary inside: the error passed on has left them
    onErrorCaptured(() => {
      passedOn.error = NOTHING_PASSED_ON;
    });

    const query = computed<RendererQueryState>(() => {
      const { isQueryLoading: isLoading, queryErrors, hasQueries } = tree.value;
      return {
        isLoading,
        errors: queryErrors,
        retry: () => runtime.retry(),
        refresh: hasQueries ? () => runtime.refresh() : undefined,
        isRetrying: queryErrors.length > 0 && isLoading,
      };
    });
    provide(RENDERER_CONTEXT_KEY, {
      root: computed(() => tree.value.root),
      query,
      loader: () => h(props.queryLoader ?? Spinner),
    });

    // A single child is returned as is, so the component keeps a single element root.
    return () => {
      const children = slots["default"]?.();
      return children?.length === 1 ? children[0] : children;
    };
  },
});

/** The runtime without presentation: renders its default slot. */
const Root: OptionsComponent<typeof rendererProps> = defineComponent({
  name: "RendererRoot",
  props: rendererProps,
  setup(props, { slots }) {
    return () => h(RendererMessage, { ...props, key: libraryKey(props.library) }, slots);
  },
});

/** Displays generated content, preserving mounted components while queries load or fail. */
export const RendererContent: OptionsComponent<{ hidden: BooleanConstructor }> = defineComponent({
  name: "RendererContent",
  inheritAttrs: false,
  props: { hidden: Boolean },
  setup(props, { attrs }) {
    const { root, query } = useRendererContext();
    return () => {
      if (!root.value) return null;
      const { isLoading, errors } = query.value;
      return h(
        View,
        {
          ...attrs,
          "aria-busy": isLoading,
          hidden: props.hidden || errors.length > 0,
          dimmed: isLoading,
        },
        () => h(ElementRenderer, { node: root.value! }),
      );
    };
  },
});

/** Shows query loading feedback, except while a query failure is being displayed. */
export const RendererQueryLoading: OptionsComponent = defineComponent({
  name: "RendererQueryLoading",
  setup(_props, { slots }) {
    const { query, loader } = useRendererContext();
    return () => {
      const { isLoading, errors } = query.value;
      if (!isLoading || errors.length > 0) return null;
      return slots["default"] ? slots["default"]() : loader();
    };
  },
});

/** Shows its slot when queries fail; renders nothing without one. */
export const RendererQueryError: OptionsComponent = defineComponent({
  name: "RendererQueryError",
  setup(_props, { slots }) {
    const query = useRendererQuery();
    return () => (query.value.errors.length === 0 ? null : slots["default"]?.());
  },
});

/** A button that retries the failed queries. */
export const RendererRetry: OptionsComponent<{ disabled: BooleanConstructor }> = defineComponent({
  name: "RendererRetry",
  inheritAttrs: false,
  props: { disabled: Boolean },
  setup(props, { attrs, slots }) {
    const query = useRendererQuery();
    return () => {
      const { retry, isLoading, errors } = query.value;
      return h(
        Button,
        {
          ...attrs,
          disabled: props.disabled || isLoading || errors.length === 0,
          onActivate: retry,
        },
        slots,
      );
    };
  },
});

/** What `Renderer` shows without a slot, to compose with your own. */
export const RendererDefaultContent: OptionsComponent = defineComponent({
  name: "RendererDefaultContent",
  setup() {
    const { root, query, loader } = useRendererContext();
    return () => {
      if (!root.value) return null;
      const loading = query.value.isLoading;
      // Fixed child slots: toggling the loader never moves the content.
      return h(View, { "aria-busy": loading, style: { position: "relative" } }, () => [
        loading ? loader() : null,
        h(View, { dimmed: loading }, () => h(ElementRenderer, { node: root.value! })),
      ]);
    };
  },
});

// Typed as Root (same props), so the emitted declaration names that type instead of
// expanding it: the expanded instance type does not check with skipLibCheck off.
// Attributes (class, style, id, listeners) go on the default content's root div, as in 0.4.
const DefaultRenderer: typeof Root = defineComponent({
  name: "Renderer",
  inheritAttrs: false,
  props: rendererProps,
  setup(props, { slots, attrs }) {
    // One vnode, not an array: a single root chain down to the div carries scoped-style ids,
    // directives (v-show) and $el, as in 0.4.
    return () =>
      h(Root, props, {
        default: () => (slots["default"] ? slots["default"]() : h(RendererDefaultContent, attrs)),
      });
  },
});

/**
 * The Renderer's props in a template, with `onAction` typed by the library's custom actions.
 * `onAction` is a method, so props typed `RendererProps<typeof library>` also check where the
 * library is not inferred, as in `h(Renderer, props)`.
 */
type GenericRendererProps<L extends Library> = Omit<
  RendererProps,
  "library" | "response" | "onAction"
> & {
  library: L;
  response?: string | null;
  onAction?(event: LibraryActionEvent<L>): void;
} & PublicProps;

/**
 * Generic over the library, so a template types `@action`'s event by `:library`'s custom actions,
 * as `RendererProps<typeof library>` does in script. Types only: the component is Root's.
 */
type GenericRenderer = new <L extends Library = Library>(
  props: GenericRendererProps<L>,
) => Omit<InstanceType<typeof Root>, "$props"> & { $props: GenericRendererProps<L> };

/** The runtime without presentation: renders its default slot. Generic over the library. */
export const RendererRoot = Root as unknown as GenericRenderer;

/** `Renderer` and its slots; `Renderer` and `Renderer.Root` are generic over the library. */
export type RendererComponent = GenericRenderer & {
  Root: GenericRenderer;
  Content: typeof RendererContent;
  DefaultContent: typeof RendererDefaultContent;
  QueryLoading: typeof RendererQueryLoading;
  QueryError: typeof RendererQueryError;
  Retry: typeof RendererRetry;
};

/**
 * Render with the default presentation, or compose slots around one shared runtime. Cast to add
 * the generic signature, which `defineComponent` cannot infer; the component is unchanged.
 * __tests__/RendererEvents.vue pins the cast (vue-tsc).
 */
export const Renderer = Object.assign(DefaultRenderer, {
  Root: RendererRoot,
  Content: RendererContent,
  DefaultContent: RendererDefaultContent,
  QueryLoading: RendererQueryLoading,
  QueryError: RendererQueryError,
  Retry: RendererRetry,
}) as unknown as RendererComponent;
