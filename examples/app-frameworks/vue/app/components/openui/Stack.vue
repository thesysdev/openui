<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { StackSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof StackSchema>>();
const gaps = { sm: "gap-2", md: "gap-4", lg: "gap-6" };
</script>

<template>
  <div class="flex min-w-0 flex-col" :class="gaps[p.props.gap ?? 'md']">
    <RenderNode :value="p.props.children" />
  </div>
</template>
