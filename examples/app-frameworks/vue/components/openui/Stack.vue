<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import type { StackSchema } from "~/lib/schemas";

const { props } = defineProps<ComponentRenderProps<typeof StackSchema>>();
</script>

<template>
  <div class="flex flex-col gap-4">
    <RenderNode :value="props.children" />
  </div>
</template>
