<script setup lang="ts">
import { Minus, TrendingDown, TrendingUp } from "@lucide/vue";
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import type { StatSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof StatSchema>>();
const trends = {
  up: { icon: TrendingUp, class: "text-emerald-600 dark:text-emerald-400" },
  down: { icon: TrendingDown, class: "text-destructive" },
  neutral: { icon: Minus, class: "text-muted-foreground" },
};
</script>

<template>
  <div class="flex min-w-0 flex-1 basis-36 flex-col gap-1 rounded-lg border p-3">
    <span class="text-muted-foreground text-sm">{{ p.props.label }}</span>
    <span class="truncate text-2xl font-semibold tabular-nums">{{ p.props.value }}</span>
    <span
      v-if="p.props.change"
      class="inline-flex items-center gap-1 text-sm"
      :class="trends[p.props.trend ?? 'neutral'].class"
    >
      <component :is="trends[p.props.trend ?? 'neutral'].icon" class="size-3.5" />
      {{ p.props.change }}
    </span>
  </div>
</template>
