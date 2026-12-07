import { isElementNode, type ElementNode } from "@openuidev/lang-core";
import { rendersSame, type RendererRuntime } from "@openuidev/lang-core/runtime";
import {
  camelize,
  defineComponent,
  Fragment,
  h,
  inject,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  onUnmounted,
  onUpdated,
  ref,
  shallowRef,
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

/**
 * @internal The error a boundary of the Renderer is passing on to the app, so the boundaries
 * around it pass it on too. Per Renderer; the Renderer clears it once the error has passed
 * every boundary (or after the current task, when a component on the way stops it), so a later
 * throw of the same value is caught again.
 */
export const PASSED_ON: InjectionKey<{ error: unknown; removed?: string }> =
  Symbol("openui-passed-on");
export const NOTHING_PASSED_ON = Symbol("nothing");

// ─── Render props: only the ones a component declares ───

// Vue's error info for an unmount hook and for a render function, in development and production
const UNMOUNT_HOOK = /^(beforeUnmount hook|unmounted hook)$|#runtime-b?um$/;
const RENDER_FUNCTION = /^render function$|#runtime-1$/;

const RENDER_PROPS = ["props", "renderNode", "statementId"] as const;
type RenderProp = (typeof RENDER_PROPS)[number];
type PropsSource = { props?: unknown; extends?: unknown; mixins?: unknown[] };
const renderPropsCache = new WeakMap<object, readonly RenderProp[]>();

/** The prop names a component's options declare, with `extends` and `mixins`; null without any. */
function declaredProps(comp: unknown): Set<string> | null {
  if (!comp || (typeof comp !== "object" && typeof comp !== "function")) return null;
  const { props, extends: base, mixins = [] } = comp as PropsSource;
  let names: Set<string> | null = null;
  if (props && typeof props === "object") {
    names = new Set((Array.isArray(props) ? props : Object.keys(props)).map((k) => camelize(k)));
  }
  for (const source of [base, ...mixins]) {
    const inherited = declaredProps(source);
    if (inherited) names = new Set([...(names ?? []), ...inherited]);
  }
  return names;
}

/**
 * The render props a component receives (0.4 compat): a component with a `props` option gets the
 * ones it declares, so none fall through to its root element as attributes; a function component
 * gets all three; any other component gets `props` and `renderNode`, as attrs, as 0.4 passed them.
 */
function renderPropsOf(comp: Component): readonly RenderProp[] {
  let keys = renderPropsCache.get(comp);
  if (!keys) {
    const declared = declaredProps(comp);
    keys = declared
      ? RENDER_PROPS.filter((k) => declared.has(k))
      : typeof comp === "function"
        ? RENDER_PROPS
        : (["props", "renderNode"] as const);
    renderPropsCache.set(comp, keys);
  }
  return keys;
}

/**
 * Renders one element with its library component.
 *
 * Skip: an element a chunk leaves unchanged (`rendersSame`) is passed the props object it was
 * last rendered with, so Vue skips updating the component (React's `memo(…, rendersSame)`).
 *
 * Error boundary (React's ElementErrorBoundary): when the element's component throws while it
 * is set up, rendered or mounted, the last good element is rendered afresh and the error is
 * reported through the runtime (which ignores it while streaming). Like React, which resets the boundary on every RenderNode render,
 * it retries when a different element arrives, when streaming starts or ends, and when the store
 * or query results change (the epoch). A component that threw re-rendering itself keeps its
 * props, so it is remounted with the last good element.
 */
const elementProps = {
  node: { type: Object as PropType<ElementNode>, required: true as const },
};

export const ElementRenderer: OptionsComponent<typeof elementProps> = defineComponent({
  name: "OpenUIElement",
  props: elementProps,
  setup(props) {
    const ctx = useOpenUI();
    const setRenderError = inject(SET_RENDER_ERROR)!;
    const passed = inject(PASSED_ON)!;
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
    // Something to do on the next change of streaming or of the store or query results (a failed
    // element to retry, an error to clear): only then are they watched. Watching them in every
    // element would do work per element on every store write (isStreaming is computed from the
    // render, which follows the epoch), so typing would slow down as the reply grows.
    const pending = shallowRef(false);
    const updatePending = () => (pending.value = !!failed || recovered || removedReported);
    const childKey = ref(0);
    const renders = ref(0);

    // The render window, as React's boundary catches only render errors: from this boundary's
    // render to its mounted or updated hook, the element's component is set up, rendered and
    // mounted, its children too; and from its own update's start to its updated hook. Errors
    // outside it (event handlers, async code, watchers run on their own) go on to the app.
    let rendering = false;
    let childUpdating = false;
    // A component this element no longer shows threw while unmounted: its error, kept until the
    // element changes again. The update itself is good and stays, as React shows it.
    const removedBoundary = {};
    let removedReported = false;
    let unmounting = false;
    onBeforeUnmount(() => (unmounting = true));
    onErrorCaptured((error, _instance, info) => {
      // A nested element's boundary passed it on: not a render error here either
      if (error === passed.error) return;
      if (UNMOUNT_HOOK.test(info)) {
        const component = passed.removed ?? (good ?? shown).typeName;
        // Unmounted with it: a boundary that stays reports it, naming this element
        if (unmounting) {
          passed.removed = component;
          return;
        }
        passed.removed = undefined;
        removedReported = true;
        updatePending();
        setRenderError(removedBoundary, { component, error });
        return false;
      }
      // A component inside re-rendered itself: a render error too
      if (!rendering && !childUpdating && !RENDER_FUNCTION.test(info)) {
        passed.error = error;
        // Errors pass up the boundaries synchronously. A component between them that stops the
        // error keeps it from the Renderer, so it is also cleared once this pass is over.
        queueMicrotask(() => {
          if (passed.error === error) passed.error = NOTHING_PASSED_ON;
        });
        return;
      }
      if (good === shown && !attempt) {
        attempt = "remount";
        childKey.value++;
      } else {
        attempt = null;
        renders.value++;
      }
      failed = shown;
      updatePending();
      setRenderError(boundary, { component: shown.typeName, error });
      return false;
    });

    const rendered = () => {
      rendering = false;
      childUpdating = false;
      if (attempt === "remount") {
        // The remounted child rendered: it recovered. Its error stays until the next change.
        attempt = null;
        failed = null;
        recovered = true;
        updatePending();
        return;
      }
      attempt = null;
      if (!failed) {
        good = shown;
        recovered = false;
        updatePending();
        setRenderError(boundary, null);
      }
    };
    onMounted(rendered);
    onUpdated(rendered);
    onUnmounted(() => {
      setRenderError(boundary, null);
      setRenderError(removedBoundary, null);
    });

    const clearRecovered = () => {
      if (removedReported) {
        removedReported = false;
        updatePending();
        setRenderError(removedBoundary, null);
      }
      if (!recovered) return;
      recovered = false;
      updatePending();
      setRenderError(boundary, null);
    };

    // Render again, and so retry a failed element
    const retry = () => {
      // The child still has the failed element's props: remount it to run it again
      if (failed === good) childKey.value++;
      failed = null;
      attempt = "retry";
      updatePending();
      renders.value++;
    };
    watch(
      () => props.node,
      (node) => {
        if (failed && !rendersSame(failed, node)) retry();
        else clearRecovered();
      },
    );
    watch(
      () => pending.value && `${ctx.isStreaming.value} ${ctx.epoch.value}`,
      (now, before) => {
        // Only pending changed: nothing to follow yet
        if (now === false || before === false) return;
        if (failed) retry();
        else clearRecovered();
      },
    );

    const onVnodeBeforeUpdate = () => (childUpdating = true);
    const onVnodeUpdated = () => (childUpdating = false);

    return () => {
      rendering = true;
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
      const passed: Record<string, unknown> = {
        key: childKey.value,
        onVnodeBeforeUpdate,
        onVnodeUpdated,
      };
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
    // An element keyed by its index directly; anything else (text, a nested array) in a keyed
    // Fragment. A Fragment per element would add two empty text nodes for each one.
    return value.map((v, i) =>
      isElement(v)
        ? h(ElementRenderer, { node: toRaw(v) as ElementNode, key: i })
        : h(Fragment, { key: i }, [renderDeep(v)]),
    );
  }
  if (isElement(value)) return h(ElementRenderer, { node: toRaw(value) as ElementNode });
  return null;
}

const isElement = (value: unknown): boolean =>
  typeof value === "object" && value !== null && isElementNode(toRaw(value));

/**
 * Renders a parsed value (an element, an array, a string) where it sits in a template, as
 * `renderNode(value)` does in a render function: `<RenderNode :value="p.props.children" />`.
 * Use it under a `Renderer`.
 */
export const RenderNode: OptionsComponent<{ value: null }> = defineComponent({
  name: "RenderNode",
  props: { value: null },
  setup(props) {
    const ctx = useOpenUI();
    return () => ctx.renderNode(props.value);
  },
});
