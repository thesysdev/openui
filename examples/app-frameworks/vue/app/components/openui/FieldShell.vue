<script setup lang="ts">
import { Label } from "@/components/ui/label";

defineProps<{ label: string; inputId: string; error?: string }>();
</script>

<template>
  <div class="flex min-w-0 flex-col gap-2">
    <Label :for="inputId">{{ label }}</Label>
    <slot />
    <p v-if="error" :id="`${inputId}-error`" class="text-destructive text-sm">{{ error }}</p>
  </div>
</template>
