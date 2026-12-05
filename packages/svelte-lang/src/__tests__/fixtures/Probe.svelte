<script lang="ts">
  import { getOpenUIContext, type ActionPlan, type ComponentRenderProps } from "../../lib/index.js";
  import type { ActionConfig } from "@openuidev/lang-core/runtime";

  let { props }: ComponentRenderProps<{ label: string; action?: ActionPlan | ActionConfig }> = $props();
  const ui = getOpenUIContext();
</script>

<button onclick={() => ui.triggerAction(props.label, ui.formName, props.action)}>{props.label}</button>
