<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { CardSchema } from "~/lib/schemas";

const { props } = defineProps<ComponentRenderProps<typeof CardSchema>>();
</script>

<template>
  <div
    class="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 shadow-sm"
  >
    <h3 v-if="props.title" class="text-base font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
      {{ props.title }}
    </h3>
    <div v-if="props.children" class="space-y-2">
      <RenderNode :value="props.children" />
    </div>
  </div>
</template>
