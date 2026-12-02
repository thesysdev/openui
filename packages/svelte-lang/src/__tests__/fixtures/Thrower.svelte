<script lang="ts">
  import { getOpenUIContext, type ComponentRenderProps } from "../../lib/index.js";

  // Broken when `fail`, while the store key `failOnState` is truthy, or while
  // `failWhileStreaming` and streaming. Throws while rendering, or from an effect when `effectFail`.
  let {
    props,
  }: ComponentRenderProps<{
    label: string;
    fail?: boolean;
    effectFail?: boolean;
    failOnState?: string;
    failWhileStreaming?: boolean;
  }> = $props();
  const ctx = getOpenUIContext();
  const broken = $derived(
    !!props.fail ||
      (!!props.failOnState && !!ctx.storeSnapshot[props.failOnState]) ||
      (!!props.failWhileStreaming && ctx.isStreaming),
  );
  const text = $derived.by(() => {
    if (broken && !props.effectFail) throw new Error("boom");
    return props.label;
  });
  $effect(() => {
    if (broken && props.effectFail) throw new Error("effect boom");
  });
</script>

<span>{text}</span>
