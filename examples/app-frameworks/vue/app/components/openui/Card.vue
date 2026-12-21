<script setup lang="ts">
import { RenderNode, type ComponentRenderProps } from "@openuidev/vue-lang";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CardSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof CardSchema>>();
</script>

<template>
  <Card class="min-w-0 flex-1 basis-64">
    <CardHeader>
      <CardTitle>{{ p.props.title }}</CardTitle>
      <CardDescription v-if="p.props.description">{{ p.props.description }}</CardDescription>
    </CardHeader>
    <CardContent class="flex min-w-0 flex-col gap-4">
      <RenderNode :value="p.props.children" />
    </CardContent>
  </Card>
</template>
