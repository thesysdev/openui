<script lang="ts">
  import { createStateField, type ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ name: string; value?: unknown }> = $props();
  const field = createStateField(
    () => props.name,
    () => props.value,
  );
</script>

<input
  name={props.name}
  value={(field.value as string | undefined) ?? ""}
  oninput={(event) => field.setValue(event.currentTarget.value)}
/>
