<script module lang="ts">
  import { z } from "zod/v4";

  export const schema = z.object({
    variant: z.enum(["info", "success", "warning", "error"]),
    title: z.string(),
    description: z.string().optional(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  import CircleAlertIcon from "@lucide/svelte/icons/circle-alert";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import InfoIcon from "@lucide/svelte/icons/info";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import * as Alert from "$lib/components/ui/alert";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const icons = { info: InfoIcon, success: CircleCheckIcon, warning: TriangleAlertIcon, error: CircleAlertIcon };
  const Icon = $derived(icons[props.variant] ?? InfoIcon);
</script>

<Alert.Root variant={props.variant === "error" ? "destructive" : "default"}>
  <Icon />
  <Alert.Title>{props.title}</Alert.Title>
  {#if props.description}
    <Alert.Description>{props.description}</Alert.Description>
  {/if}
</Alert.Root>
