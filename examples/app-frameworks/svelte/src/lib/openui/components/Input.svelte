<script module lang="ts">
  import { reactive } from "@openuidev/svelte-lang";
  import { z } from "zod/v4";
  import { rulesSchema } from "../rules";

  export const schema = z.object({
    name: z.string(),
    label: z.string(),
    placeholder: z.string().optional(),
    type: z.enum(["text", "email", "number", "password", "url"]).optional(),
    rules: rulesSchema,
    value: reactive(z.string().optional()),
  });
</script>

<script lang="ts">
  import {
    createStateField,
    getFormValidation,
    getOpenUIContext,
    parseStructuredRules,
    type ComponentRenderProps,
  } from "@openuidev/svelte-lang";
  import { Input } from "$lib/components/ui/input";
  import FieldShell from "./FieldShell.svelte";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const id = $props.id();
  const ui = getOpenUIContext();
  const validation = getFormValidation();
  // Bound to a $variable when `value` is one, else stored under the Form's name
  const field = createStateField(() => props.name, () => props.value);
  const rules = $derived(parseStructuredRules(props.rules));
  const error = $derived(validation?.errors[field.name]);

  // Register the rules once the field has streamed in
  $effect(() => {
    if (ui.isStreaming || !validation || rules.length === 0) return;
    const name = field.name;
    validation.registerField(name, rules, () => field.value);
    return () => validation.unregisterField(name);
  });
</script>

<FieldShell {id} label={props.label} required={rules.some((rule) => rule.type === "required")} {error}>
  <Input
    {id}
    name={field.name}
    type={props.type ?? "text"}
    placeholder={props.placeholder ?? ""}
    bind:value={field.value}
    disabled={ui.isStreaming}
    aria-invalid={error ? true : undefined}
    aria-describedby={error ? `${id}-error` : undefined}
    onfocus={() => validation?.clearFieldError(field.name)}
    oninput={() => validation?.clearFieldError(field.name)}
    onblur={(event) => rules.length && validation?.validateField(field.name, event.currentTarget.value, rules)}
  />
</FieldShell>
