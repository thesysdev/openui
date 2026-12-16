<!-- An SFC typed from its schema: defineProps<ComponentRenderProps<typeof Schema>>(). -->
<script setup lang="ts">
import type { ComponentRenderProps } from "../library.js";
import type { GreetingSchema } from "./schemas.js";

const p = defineProps<ComponentRenderProps<typeof GreetingSchema>>();
const name: string = p.props.name;
// @ts-expect-error mood is "happy" | "excited" | undefined, not a number
const mood: number = p.props.mood;
void mood;
</script>

<template>
  <p class="greeting" :data-mood="p.props.mood">Hello, {{ name.toUpperCase() }}!</p>
</template>
