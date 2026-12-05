<script setup lang="ts">
import { useRenderNode } from "@openuidev/vue-lang";

const { props } = defineProps<{ props: { children?: unknown } }>();
const renderNode = useRenderNode();
// Defined once: an inline `() => ...` in the template is a new component each render and remounts the children
const Children = () => renderNode(props.children);
</script>

<template>
  <div class="flex flex-col gap-4">
    <Children v-if="props.children" />
  </div>
</template>
