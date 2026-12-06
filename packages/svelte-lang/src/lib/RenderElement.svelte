<script lang="ts" module>
  import type { ElementNode } from "@openuidev/lang-core";
  import type { ComponentRenderer } from "./library.js";

  /** An element with the component that renders it. */
  export interface Rendered {
    el: ElementNode;
    Comp: ComponentRenderer<any>;
  }

  /** A component being destroyed, with the element boundaries around it (outermost first). */
  export interface Removal {
    component: string;
    boundaries: object[];
  }

  /**
   * Per message, the components whose destruction has started and not finished. A component's
   * effect cleanup that throws stops it, and Svelte passes the error to the boundary of the
   * element whose update destroyed the component, which finds it here.
   */
  export const removals = new WeakMap<object, Removal[]>();
  /** Context: the element boundaries around a component, outermost first. */
  export const BOUNDARIES = Symbol("openui-element-boundaries");
</script>

<script lang="ts">
  import { isElementNode } from "@openuidev/lang-core";
  import { getContext, untrack } from "svelte";
  import RenderNode from "./RenderNode.svelte";
  import { getRendererRuntime } from "./runtime.svelte.js";

  interface Props extends Rendered {
    /**
     * Called after `el` rendered without throwing. Child effects run first, and an error in
     * the component's render or effects destroys this effect before it runs.
     */
    onrender?: (rendered: Rendered) => void;
    /** Called before `el` renders: when this element is created and when `el` or `Comp` changes. */
    onattempt?: () => void;
  }

  let { el, Comp, onrender, onattempt }: Props = $props();

  // The element's type, for a cleanup error: props may be gone when the component is destroyed
  let typeName = "";
  $effect.pre(() => {
    typeName = el.typeName;
    void Comp;
    untrack(() => onattempt?.());
  });

  $effect(() => {
    onrender?.({ el, Comp });
  });

  // Marked before the component is destroyed ($effect.pre cleanups run before the template's)
  // and unmarked after ($effect cleanups run after it), so a cleanup that throws leaves it marked.
  // Only a mounted component: one that threw while rendering has no $effect to unmark it.
  // RenderNode renders one RenderElement per component.
  const boundaries = getContext<object[]>(BOUNDARIES);
  const message = getRendererRuntime();
  let mounted = false;
  let removal: Removal | undefined;
  $effect.pre(() => () => {
    if (!mounted) return;
    if (!removals.has(message)) removals.set(message, []);
    removal = { component: typeName, boundaries };
    removals.get(message)!.push(removal);
  });
  $effect(() => {
    mounted = true;
    return () => {
      const removing = removals.get(message) ?? [];
      const i = removing.indexOf(removal!);
      if (i >= 0) removing.splice(i, 1);
    };
  });
</script>

<!-- Renders any value: elements, arrays (by index, as React keys them), and scalars as text. -->
{#snippet renderNode(value: unknown)}
  {#if Array.isArray(value)}
    {#each value as item}
      {@render renderNode(item)}
    {/each}
  {:else if typeof value === "string" || typeof value === "number" || typeof value === "boolean"}
    {String(value)}
  {:else if isElementNode(value)}
    <RenderNode node={value} />
  {/if}
{/snippet}

<!-- The schema's fields are passed at the top level too, so a component can take them straight
     from $props(); `props`, `renderNode` and `statementId` win over a field of the same name. -->
<Comp {...el.props} props={el.props} {renderNode} statementId={el.statementId} />
