<script setup lang="ts">
import {
  createFormValidation,
  provideFormName,
  provideFormValidation,
  RenderNode,
  type ComponentRenderProps,
} from "@openuidev/vue-lang";
import { computed } from "vue";
import type { FormSchema } from "./definitions";

const p = defineProps<ComponentRenderProps<typeof FormSchema>>();
provideFormValidation(createFormValidation());
provideFormName(computed(() => p.props.name));
</script>

<template>
  <form :aria-label="p.props.name" class="flex min-w-0 flex-col gap-4" novalidate @submit.prevent>
    <RenderNode :value="p.props.fields" />
    <div class="flex flex-wrap gap-2">
      <RenderNode :value="p.props.buttons" />
    </div>
  </form>
</template>
