<!-- A Renderer whose callbacks are bound with @action, @error and @state-update. -->
<script setup lang="ts">
import type { ActionEvent, OpenUIError } from "@openuidev/lang-core";
import { Renderer } from "../Renderer.js";
import { library } from "./fixtures.js";

defineProps<{ response: string }>();
const emit = defineEmits<{
  action: [ActionEvent];
  error: [OpenUIError[]];
  state: [Record<string, unknown>];
}>();
</script>

<template>
  <Renderer
    :response="response"
    :library="library"
    @action="emit('action', $event)"
    @error="emit('error', $event)"
    @state-update="emit('state', $event)"
  />
</template>
