<script lang="ts">
  import { getOpenUIContext, type ComponentRenderProps } from "../../lib/index.js";

  // Writes `value` to the store key `target` from an effect, each time its props change:
  // a store change made in the same flush, after the components rendered.
  let { props }: ComponentRenderProps<{ target: string; value?: unknown; version?: number }> =
    $props();
  const ctx = getOpenUIContext();

  $effect(() => {
    const { target, value } = props;
    ctx.store.set(target, value);
  });
</script>
