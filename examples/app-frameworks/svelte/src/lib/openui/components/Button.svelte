<script module lang="ts">
  import { action } from "@openuidev/svelte-lang";
  import { z } from "zod/v4";

  export const schema = z.object({
    label: z.string(),
    action: action().optional(),
    variant: z.enum(["primary", "secondary", "outline"]).optional(),
  });
</script>

<script lang="ts">
  import {
    ACTION_STEPS,
    getFormName,
    getFormValidation,
    getOpenUIContext,
    type ActionPlan,
    type ComponentRenderProps,
  } from "@openuidev/svelte-lang";
  import { Button } from "$lib/components/ui/button";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const ui = getOpenUIContext();
  const formName = getFormName();
  const validation = getFormValidation();

  const variants = { primary: "default", secondary: "secondary", outline: "outline" } as const;

  // The action prop holds the evaluated action plan at runtime
  const isActionPlan = (value: unknown): value is ActionPlan =>
    typeof value === "object" && value !== null && "steps" in value && Array.isArray(value.steps);

  function onclick() {
    // A primary button in a Form validates the form first when its action sends or changes data
    if (validation && (props.variant ?? "primary") === "primary") {
      const needsValidation =
        !isActionPlan(props.action) ||
        props.action.steps.some(
          (step) =>
            step.type === ACTION_STEPS.ToAssistant ||
            step.type === "custom_action" ||
            (step.type === ACTION_STEPS.Run && step.refType === "mutation"),
        );
      if (needsValidation && !validation.validateForm()) return;
    }
    ui.triggerAction(props.label, formName, props.action);
  }
</script>

<Button
  data-openui="Button"
  variant={variants[props.variant ?? "primary"]}
  class="h-auto min-h-9 whitespace-normal"
  disabled={ui.isStreaming}
  {onclick}
>
  {props.label}
</Button>
