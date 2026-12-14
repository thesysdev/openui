<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "@lucide/vue";
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import { computed } from "vue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { renderInlineMarkdown } from "@/lib/markdown";
import type { CalloutSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof CalloutSchema>>();
const icons = { info: Info, success: CircleCheck, warning: TriangleAlert, error: CircleAlert };
const description = computed(() => renderInlineMarkdown(p.props.description ?? ""));
</script>

<template>
  <Alert :variant="p.props.variant === 'error' ? 'destructive' : 'default'">
    <component :is="icons[p.props.variant] ?? Info" />
    <AlertTitle>{{ p.props.title }}</AlertTitle>
    <!-- eslint-disable-next-line vue/no-v-html -- sanitized in renderInlineMarkdown -->
    <AlertDescription v-if="p.props.description"><span v-html="description" /></AlertDescription>
  </Alert>
</template>
