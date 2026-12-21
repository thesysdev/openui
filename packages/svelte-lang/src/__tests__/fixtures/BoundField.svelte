<script lang="ts">
  import type { StateField } from "@openuidev/lang-core";
  import { createStateField, type ComponentRenderProps } from "../../lib/index.js";

  // bind:value on the field: assigning field.value calls setValue
  let { props }: ComponentRenderProps<{ name: string; value?: StateField<string | undefined> }> =
    $props();
  const field = createStateField(
    () => props.name,
    () => props.value,
  );
</script>

<input name={props.name} bind:value={field.value} />
