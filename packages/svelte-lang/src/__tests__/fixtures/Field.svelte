<script lang="ts">
  import { useStateField, type ComponentRenderProps } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ name: string; value?: unknown }> = $props();
  const field = useStateField(
    () => props.name,
    () => props.value,
  );
</script>

<input
  name={props.name}
  value={(field.value as string | undefined) ?? ""}
  oninput={(event) => field.setValue(event.currentTarget.value)}
/>
