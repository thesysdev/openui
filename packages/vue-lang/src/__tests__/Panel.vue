<!-- A container SFC rendering its children in the template with <RenderNode>. -->
<script setup lang="ts">
import type { ComponentRenderProps } from "../library.js";
import { RenderNode } from "../RenderNode.js";
import type { PanelSchema } from "./schemas.js";

const p = defineProps<ComponentRenderProps<typeof PanelSchema>>();
</script>

<template>
  <section class="panel">
    <h3>{{ p.props.title }}</h3>
    <RenderNode :value="p.props.children" />
  </section>
</template>
