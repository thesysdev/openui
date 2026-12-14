<!-- Type test (vue-tsc, run by `ci`): a wrapper's props typed as RendererProps<typeof library>,
     with custom actions, bound to <Renderer> with v-bind. -->
<script setup lang="ts">
import { z } from "zod/v4";
import { defineAction, Renderer, type RendererProps } from "../index.js";
import { library } from "./fixtures.js";

const withActions = library.extend({
  actions: {
    add: [
      defineAction({
        name: "Copy",
        description: "Copies text",
        params: z.object({ text: z.string() }),
      }),
    ],
  },
});
const props = defineProps<RendererProps<typeof withActions>>();
</script>

<template>
  <Renderer v-bind="props" />
  <Renderer.Root v-bind="props" />
</template>
