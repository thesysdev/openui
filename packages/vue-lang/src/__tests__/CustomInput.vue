<!-- A custom component written as an SFC: typed render props, a reactive() binding. -->
<script setup lang="ts">
import type { StateField } from "@openuidev/lang-core";
import type { ComponentRenderProps } from "../library.js";
import { useStateField } from "../useStateField.js";

// A reactive() prop is typed as a StateField; useStateField reads its value type from it
const p =
  defineProps<ComponentRenderProps<{ name: string; value: StateField<string | undefined> }>>();
const field = useStateField(
  () => p.props.name,
  () => p.props.value,
);
</script>

<template>
  <input
    :name="field.name"
    :value="field.value ?? ''"
    @input="field.setValue(($event.target as HTMLInputElement).value)"
  />
</template>
