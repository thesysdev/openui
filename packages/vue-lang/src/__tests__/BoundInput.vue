<!-- A custom component bound with v-model: assigning field.value calls setValue. -->
<script setup lang="ts">
import type { StateField } from "@openuidev/lang-core";
import type { ComponentRenderProps } from "../library.js";
import { useStateField } from "../useStateField.js";

const p =
  defineProps<ComponentRenderProps<{ name: string; value: StateField<string | undefined> }>>();
const field = useStateField(
  () => p.props.name,
  () => p.props.value,
);
</script>

<template>
  <input v-model="field.value" :name="field.name" />
</template>
