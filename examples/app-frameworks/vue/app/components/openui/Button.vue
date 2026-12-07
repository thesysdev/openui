<script setup lang="ts">
import {
  ACTION_STEPS,
  useFormName,
  useFormValidation,
  useIsStreaming,
  useTriggerAction,
  type ComponentRenderProps,
} from "@openuidev/vue-lang";
import { Button } from "@/components/ui/button";
import type { ButtonSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof ButtonSchema>>();
const triggerAction = useTriggerAction();
const formName = useFormName();
const formValidation = useFormValidation();
const isStreaming = useIsStreaming();

const variants = { primary: "default", secondary: "secondary", outline: "outline" } as const;

function onClick() {
  const action = p.props.action;
  // A primary button in a form validates it first when its action sends or saves the form.
  if (formValidation && (p.props.variant ?? "primary") === "primary") {
    const steps = action && "steps" in action && Array.isArray(action.steps) ? action.steps : null;
    const needsValidation =
      !steps ||
      steps.some(
        (step) =>
          step.type === ACTION_STEPS.ToAssistant ||
          step.type === "custom_action" ||
          (step.type === ACTION_STEPS.Run && step.refType === "mutation"),
      );
    if (needsValidation && !formValidation.validateForm()) return;
  }
  void triggerAction(p.props.label, formName?.value, action);
}
</script>

<template>
  <Button
    type="button"
    :variant="variants[p.props.variant ?? 'primary']"
    :disabled="isStreaming"
    class="h-auto min-h-9 max-w-full whitespace-normal"
    @click="onClick"
  >
    {{ p.props.label }}
  </Button>
</template>
