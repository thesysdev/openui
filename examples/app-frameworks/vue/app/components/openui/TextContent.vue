<script setup lang="ts">
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import { computed } from "vue";
import { renderMarkdown } from "@/lib/markdown";
import type { TextContentSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof TextContentSchema>>();
const html = computed(() => renderMarkdown(p.props.text ?? ""));
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- sanitized in renderMarkdown -->
  <div class="markdown" v-html="html" />
</template>
