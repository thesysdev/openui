import type { ActionEvent, ElementNode, OpenUIError, ParseResult } from "@openuidev/lang-core";
import type { ToolProviderInput } from "@openuidev/lang-core/runtime";
import {
  computed,
  defineComponent,
  h,
  inject,
  markRaw,
  provide,
  type Component,
  type ComputedRef,
  type InjectionKey,
  type PropType,
  type VNode,
} from "vue";
import { provideOpenUIContext, type OpenUIContextValue } from "./context.js";
import type { Library } from "./library.js";
import { Button, Spinner, View } from "./parts.js";
import { BOUNDARY_ERRORS, renderDeep, RenderNode } from "./RenderNode.js";
import { useRendererRuntime } from "./useRendererRuntime.js";

export interface RendererQueryState {
  /** Whether any query is waiting for generation or fetching data. */
  isLoading: boolean;
  errors: OpenUIError[];
  retry: () => void;
  isRetrying: boolean;
}

/** Props accepted by the Renderer (and Renderer.Root). */
export interface RendererProps {
  /** Raw response: openui-lang code, or a stored message with protocol markers. */
  response: string | null;
  /** Component library from createLibrary(). */
  library: Library;
  /** Whether the LLM is still streaming (form interactions disabled during streaming). */
  isStreaming?: boolean;
  /** Callback when a component triggers an action. */
  onAction?: (event: ActionEvent) => void;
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

/** Query loading, failures and retry of the nearest Renderer root. */
export function useRendererQuery(): ComputedRef<RendererQueryState> {
  return useRendererContext().query;
}

/** The runtime without presentation: renders its default slot. */
export const RendererRoot = defineComponent({
  name: "RendererRoot",
  props: rendererProps,
  setup(props, { slots }) {
    const { runtime, view, tree, epoch } = useRendererRuntime(props);

    const isStreaming = computed(() => view.value.isStreaming);
    const isQueryLoading = computed(() => tree.value.isQueryLoading);
    // Members of the view that keep their identity while text streams in. Reading them through
    // these computeds, never `view` itself, keeps readers (fields, getFieldValue) from
    // re-rendering on every chunk, as react-lang's context does not change per chunk.
    const library = computed(() => view.value.library as Library);
    const store = computed(() => view.value.store);
    const queryManager = computed(() => view.value.queryManager);
    const evaluationContext = computed(() => view.value.evaluationContext);
    const triggerAction = computed(() => view.value.triggerAction);
    const getFieldValue = computed(() => view.value.getFieldValue);
    const setFieldValue = computed(() => view.value.setFieldValue);
    const applyDefault = computed(() => view.value.applyDefault);
    // The same function for every view of a runtime (RendererView.getParseResult): no computed.
    const getParseResult = view.value.getParseResult;
    // One object for the Renderer's life; changing members are read through getters.
    const context: OpenUIContextValue = markRaw({
      get library() {
        return library.value;
      },
      renderNode: renderDeep,
      triggerAction: (...args: Parameters<OpenUIContextValue["triggerAction"]>) =>
        triggerAction.value(...args),
      isStreaming,
      isQueryLoading,
      get store() {
        return store.value;
      },
      epoch,
      storeSnapshot: computed(() => (void epoch.value, store.value.getSnapshot())),
      querySnapshot: computed(() => (void epoch.value, queryManager.value.getSnapshot())),
      get evaluationContext() {
        return evaluationContext.value;
      },
      getFieldValue: (formName: string | undefined, name: string) => {
        void epoch.value;
        return getFieldValue.value(formName, name);
      },
      setFieldValue: (...args: Parameters<OpenUIContextValue["setFieldValue"]>) =>
        setFieldValue.value(...args),
      applyDefault: (request) => applyDefault.value(request),
      getParseResult,
      get queryManager() {
        return queryManager.value;
      },
    });
    provideOpenUIContext(context);
    provide(BOUNDARY_ERRORS, (boundary: object, error: OpenUIError | null) => {
      if (error) runtime.reportRenderError(error, boundary);
      else runtime.clearRenderError(boundary);
    });

    const query = computed<RendererQueryState>(() => {
      const { isQueryLoading: isLoading, queryErrors } = tree.value;
      return {
        isLoading,
        errors: queryErrors,
        retry: () => view.value.retryQueries(),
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

/** Displays generated content, preserving mounted components while queries load or fail. */
export const RendererContent = defineComponent({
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
        () => h(RenderNode, { node: root.value! }),
      );
    };
  },
});

/** Shows query loading feedback, except while a query failure is being displayed. */
export const RendererQueryLoading = defineComponent({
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
export const RendererQueryError = defineComponent({
  name: "RendererQueryError",
  setup(_props, { slots }) {
    const query = useRendererQuery();
    return () => (query.value.errors.length === 0 ? null : slots["default"]?.());
  },
});

/** A button that retries the failed queries. */
export const RendererRetry = defineComponent({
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
export const RendererDefaultContent = defineComponent({
  name: "RendererDefaultContent",
  setup() {
    const { root, query, loader } = useRendererContext();
    return () => {
      if (!root.value) return null;
      const loading = query.value.isLoading;
      // Fixed child slots: toggling the loader never moves the content.
      return h(View, { "aria-busy": loading, style: { position: "relative" } }, () => [
        loading ? loader() : null,
        h(View, { dimmed: loading }, () => h(RenderNode, { node: root.value! })),
      ]);
    };
  },
});

// Typed as RendererRoot (same props), so the emitted declaration names that type instead of
// expanding it: the expanded instance type does not check with skipLibCheck off.
// Attributes (class, style, id, listeners) go on the default content's root div, as in 0.4.
const DefaultRenderer: typeof RendererRoot = defineComponent({
  name: "Renderer",
  inheritAttrs: false,
  props: rendererProps,
  setup(props, { slots, attrs }) {
    // One vnode, not an array: a single root chain down to the div carries scoped-style ids,
    // directives (v-show) and $el, as in 0.4.
    return () =>
      h(RendererRoot, props, {
        default: () => (slots["default"] ? slots["default"]() : h(RendererDefaultContent, attrs)),
      });
  },
});

/** `Renderer` and its slots, named so the emitted declaration stays a DefineComponent. */
export type RendererComponent = typeof RendererRoot & {
  Root: typeof RendererRoot;
  Content: typeof RendererContent;
  DefaultContent: typeof RendererDefaultContent;
  QueryLoading: typeof RendererQueryLoading;
  QueryError: typeof RendererQueryError;
  Retry: typeof RendererRetry;
};

/** Render with the default presentation, or compose slots around one shared runtime. */
export const Renderer: RendererComponent = Object.assign(DefaultRenderer, {
  Root: RendererRoot,
  Content: RendererContent,
  DefaultContent: RendererDefaultContent,
  QueryLoading: RendererQueryLoading,
  QueryError: RendererQueryError,
  Retry: RendererRetry,
});
