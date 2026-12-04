<script lang="ts" module>
  import type { ElementNode } from "@openuidev/lang-core";
  import type { ComponentRenderer } from "./library.js";

  /** An element with the component that renders it. */
  export interface Rendered {
    el: ElementNode;
    Comp: ComponentRenderer<any>;
  }
</script>

<script lang="ts">
  import { isElementNode } from "@openuidev/lang-core";
  import { untrack } from "svelte";
  import RenderNode from "./RenderNode.svelte";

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

  $effect.pre(() => {
    void el;
    void Comp;
    untrack(() => onattempt?.());
  });

  $effect(() => {
    onrender?.({ el, Comp });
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

<Comp props={el.props} {renderNode} statementId={el.statementId} />
