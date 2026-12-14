<script setup lang="ts">
import {
  parseStructuredRules,
  useFormValidation,
  useIsStreaming,
  useStateField,
  type ComponentRenderProps,
} from "@openuidev/vue-lang";
import { computed, useId, watchEffect } from "vue";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { SelectSchema } from "./definitions";
import FieldShell from "./FieldShell.vue";

const p = defineProps<ComponentRenderProps<typeof SelectSchema>>();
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
    <Select
      v-model="field.value"
      :name="field.name"
      :disabled="isStreaming"
      @update:model-value="formValidation?.validateField(field.name, field.value, rules)"
    >
      <SelectTrigger
        :id="id"
        class="w-full"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? `${id}-error` : undefined"
      >
        <SelectValue :placeholder="p.props.placeholder ?? 'Select'" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem v-for="option in p.props.options ?? []" :key="option" :value="option">
          {{ option }}
        </SelectItem>
      </SelectContent>
    </Select>
  </FieldShell>
</template>
