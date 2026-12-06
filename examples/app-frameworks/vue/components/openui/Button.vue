<script setup lang="ts">
import { useTriggerAction, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { ButtonSchema } from "~/lib/schemas";

const { props } = defineProps<ComponentRenderProps<typeof ButtonSchema>>();
const triggerAction = useTriggerAction();
</script>

<template>
  <button
    class="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-1.5 text-sm font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
    @click="triggerAction(props.label, undefined, props.action)"
  >
    {{ props.label }}
  </button>
</template>
