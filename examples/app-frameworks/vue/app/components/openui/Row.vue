<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { RowSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof RowSchema>>();
</script>

<template>
  <div class="flex min-w-0 flex-wrap gap-3">
    <RenderNode :value="p.props.children" />
  </div>
</template>
