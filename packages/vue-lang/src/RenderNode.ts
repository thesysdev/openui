import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame, type RendererRuntime } from "@openuidev/lang-core/runtime";
import {
  camelize,
  defineComponent,
  ErrorCodes,
  Fragment,
  h,
  inject,
  onErrorCaptured,
  onMounted,
  onUnmounted,
  onUpdated,
  ref,
  toRaw,
  watch,
  type Component,
  type ComponentObjectPropsOptions,
  type ComponentOptionsMixin,
  type DefineComponent,
  type ExtractDefaultPropTypes,
  type ExtractPropTypes,
  type InjectionKey,
  type PropType,
  type PublicProps,
} from "vue";
import { useOpenUI } from "./context.js";
import type { RenderNodeResult } from "./library.js";

/**
 * @internal The type `defineComponent` infers for a component with props options `P`, spelled
 * with types imported from "vue". Left to inference, the emitted declarations import Vue's
 * internal runtime package, which apps do not depend on.
 */
export type OptionsComponent<P extends ComponentObjectPropsOptions = {}> = DefineComponent<
  ExtractPropTypes<P>,
  {},
  {},
  {},
  {},
  ComponentOptionsMixin,
  ComponentOptionsMixin,
  {},
  string,
  PublicProps,
  Readonly<ExtractPropTypes<P>>,
  ExtractDefaultPropTypes<P>
>;

/**
 * @internal The Renderer's render-error channel for its element boundaries: set or clear (null)
 * one boundary's error (ignored by the runtime while streaming). Not part of the public context.
 */
export const SET_RENDER_ERROR: InjectionKey<RendererRuntime["setRenderError"]> =
  Symbol("openui-boundary-errors");

// The phases a boundary catches: a component's setup, render and mounted hook (0.4 caught an
// error in onMounted too). Vue passes `info` as the phase name in development and as an
// error-reference link in production. The numbers are Vue's ErrorCodes, pinned to their 3.5.0
// values should a later Vue stop exporting the enum; "m" is the mounted hook's code.
const SETUP_FUNCTION = ErrorCodes?.SETUP_FUNCTION ?? 0;
const RENDER_FUNCTION = ErrorCodes?.RENDER_FUNCTION ?? 1;
export const RENDER_PHASES: ReadonlySet<string> = new Set([
  "setup function",
  "render function",
  "mounted hook",
  `https://vuejs.org/error-reference/#runtime-${SETUP_FUNCTION}`,
  `https://vuejs.org/error-reference/#runtime-${RENDER_FUNCTION}`,
  "https://vuejs.org/error-reference/#runtime-m",
]);

// ─── Render props: only the ones a component declares ───

const RENDER_PROPS = ["props", "renderNode", "statementId"] as const;
type RenderProp = (typeof RENDER_PROPS)[number];
const declaredCache = new WeakMap<object, readonly RenderProp[]>();

function declaredKeys(options: unknown, into: Set<string>): boolean {
  if (!options || (typeof options !== "object" && typeof options !== "function")) return false;
  const o = options as { props?: unknown; extends?: unknown; mixins?: unknown[] };
  let found = false;
  if (Array.isArray(o.props)) {
    for (const k of o.props) into.add(camelize(String(k)));
    found = true;
  } else if (o.props && typeof o.props === "object") {
    for (const k of Object.keys(o.props)) into.add(camelize(k));
    found = true;
  }
  if (o.extends) found = declaredKeys(o.extends, into) || found;
  for (const mixin of o.mixins ?? []) found = declaredKeys(mixin, into) || found;
  return found;
}

/**
 * The render props a component receives: the ones it declares. A component without a `props`
 * option gets `props` and `renderNode` as attrs (as in 0.4); a function component also gets
 * `statementId`.
 */
function renderPropsOf(comp: Component): readonly RenderProp[] {
  let keys = declaredCache.get(comp);
  if (!keys) {
    const declared = new Set<string>();
    const hasProps = declaredKeys(comp, declared);
    keys = hasProps
      ? RENDER_PROPS.filter((k) => declared.has(k))
      : typeof comp === "function"
        ? RENDER_PROPS
        : (["props", "renderNode"] as const);
    declaredCache.set(comp, keys);
  }
  return keys;
}

/**
 * Renders one element with its library component.
 *
 * Skip: an element a chunk leaves unchanged (`rendersSame`) is passed the props object it was
 * last rendered with, so Vue skips updating the component (React's `memo(…, rendersSame)`).
 *
 * Error boundary (React's ElementErrorBoundary): when the component's setup or render throws,
 * the last good element is rendered afresh and the error is reported through the runtime (which
 * ignores it while streaming). Like React, which resets the boundary on every RenderNode render,
 * it retries when a different element arrives, when streaming starts or ends, and when the store
 * or query results change (the epoch). A component that threw re-rendering itself keeps its
 * props, so it is remounted with the last good element.
 */
const renderNodeProps = {
  node: { type: Object as PropType<ElementNode>, required: true as const },
};

export const RenderNode: OptionsComponent<typeof renderNodeProps> = defineComponent({
  name: "OpenUIRenderNode",
  props: renderNodeProps,
  setup(props) {
    const ctx = useOpenUI();
    const setRenderError = inject(SET_RENDER_ERROR)!;
    const boundary = {};
    let shown = props.node;
    let good: ElementNode | null = null;
    // The element whose render threw; the last good one is shown meanwhile
    let failed: ElementNode | null = null;
    // In progress: a remount of the child with the last good element, or a retry
    let attempt: "remount" | "retry" | null = null;
    // A remount recovered: its error is reported once and cleared at the next change, as
    // react-lang's unowned error is dropped by its next report.
    let recovered = false;
    const childKey = ref(0);
    const renders = ref(0);

    onErrorCaptured((error, _instance, info) => {
      if (!RENDER_PHASES.has(info)) return;
      if (good === shown && !attempt) {
        attempt = "remount";
        childKey.value++;
      } else {
        attempt = null;
        renders.value++;
      }
      failed = shown;
      setRenderError(boundary, { component: shown.typeName, error });
      return false;
    });

    const rendered = () => {
      if (attempt === "remount") {
        // The remounted child rendered: it recovered. Its error stays until the next change.
        attempt = null;
        failed = null;
        recovered = true;
        return;
      }
      attempt = null;
      if (!failed) {
        good = shown;
        recovered = false;
        setRenderError(boundary, null);
      }
    };
    onMounted(rendered);
    onUpdated(rendered);
    onUnmounted(() => setRenderError(boundary, null));

    const clearRecovered = () => {
      if (!recovered) return;
      recovered = false;
      setRenderError(boundary, null);
    };

    // Render again, and so retry a failed element
    const retry = () => {
      // The child still has the failed element's props: remount it to run it again
      if (failed === good) childKey.value++;
      failed = null;
      attempt = "retry";
      renders.value++;
    };
    watch(
      () => props.node,
      (node) => {
        if (failed && !rendersSame(failed, node)) retry();
        else clearRecovered();
      },
    );
    watch([ctx.isStreaming, ctx.epoch], () => {
      if (failed) retry();
      else clearRecovered();
    });

    return () => {
      void renders.value;
      if (!rendersSame(shown, props.node)) shown = props.node;
      const el = failed ? good : shown;
      if (!el) return null;
      const Comp = ctx.library.components[el.typeName]?.component;
      if (!Comp) return null;
      const all: Record<RenderProp, unknown> = {
        props: el.props,
        renderNode: ctx.renderNode,
        statementId: el.statementId,
      };
      const passed: Record<string, unknown> = { key: childKey.value };
      for (const k of renderPropsOf(Comp)) passed[k] = all[k];
      return h(Comp as Component, passed);
    };
  },
});

/**
 * Renders a parsed value (element, array, primitive) into VNodes. Each array item is a
 * Fragment keyed by its index, so nested arrays keep their slots (React's `Fragment key={i}`).
 * Elements (`isElementNode`) render as components; other objects render nothing.
 */
export function renderDeep(value: unknown): RenderNodeResult {
  if (value == null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.map((v, i) => h(Fragment, { key: i }, [renderDeep(v)]));
  }
  if (typeof value === "object" && isElementNode(toRaw(value))) {
    return h(RenderNode, { node: toRaw(value) as ElementNode });
  }
  return null;
}
