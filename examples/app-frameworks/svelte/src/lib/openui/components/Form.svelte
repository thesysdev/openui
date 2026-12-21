<script module lang="ts">
  import { z } from "zod/v4";
  import { schema as ButtonSchema } from "./Button.svelte";
  import { schema as InputSchema } from "./Input.svelte";
  import { schema as SelectSchema } from "./Select.svelte";
  import { schema as TextareaSchema } from "./Textarea.svelte";

  export const schema = z.object({
    name: z.string(),
    fields: z.array(z.union([InputSchema, SelectSchema, TextareaSchema])),
    buttons: z.array(ButtonSchema),
  });
</script>

<script lang="ts">
  import {
    createFormValidation,
    setFormNameContext,
    setFormValidationContext,
    type ComponentRenderProps,
  } from "@openuidev/svelte-lang";

  let { props, renderNode }: ComponentRenderProps<typeof schema> = $props();

  // Fields register their rules here; a primary Button validates them before it submits
  setFormValidationContext(createFormValidation());
  // Field values are stored under the form's name and sent with the action
  setFormNameContext(() => props.name);
</script>

<form novalidate class="flex flex-col gap-4" onsubmit={(event) => event.preventDefault()}>
  {@render renderNode(props.fields)}
  {#if props.buttons?.length}
    <div class="flex flex-wrap gap-2">
      {@render renderNode(props.buttons)}
    </div>
  {/if}
</form>
