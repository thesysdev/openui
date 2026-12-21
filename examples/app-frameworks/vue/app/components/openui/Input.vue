<script setup lang="ts">
import {
  parseStructuredRules,
  useFormValidation,
  useIsStreaming,
  useStateField,
  type ComponentRenderProps,
} from "@openuidev/vue-lang";
import { computed, useId, watchEffect } from "vue";
import { Input } from "@/components/ui/input";
import type { InputSchema } from "./definitions";
import FieldShell from "./FieldShell.vue";

const p = defineProps<ComponentRenderProps<typeof InputSchema>>();
const isStreaming = useIsStreaming();
const formValidation = useFormValidation();
// The value lives in the form state, so actions send it with the form.
const field = useStateField(() => p.props.name, () => p.props.value);
const rules = computed(() => parseStructuredRules(p.props.rules));
const error = computed(() => formValidation?.getFieldError(field.name));
const id = useId();

// Register the rules once the field has streamed in.
watchEffect((onCleanup) => {
  const name = field.name;
  if (isStreaming.value || !formValidation || rules.value.length === 0) return;
  formValidation.registerField(name, rules.value, () => field.value);
  onCleanup(() => formValidation.unregisterField(name));
});
</script>

<template>
  <FieldShell :label="p.props.label" :input-id="id" :error="error">
    <Input
      :id="id"
      v-model="field.value"
      :name="field.name"
      :type="p.props.type ?? 'text'"
      :placeholder="p.props.placeholder ?? ''"
      :disabled="isStreaming"
      :aria-invalid="error ? true : undefined"
      :aria-describedby="error ? `${id}-error` : undefined"
      @update:model-value="formValidation?.clearFieldError(field.name)"
      @blur="formValidation?.validateField(field.name, field.value, rules)"
    />
  </FieldShell>
</template>
