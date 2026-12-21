<script lang="ts">
  import { getFormName, getOpenUIContext, type ActionPlan, type ComponentRenderProps } from "../../lib/index.js";
  import type { ActionConfig } from "@openuidev/lang-core/runtime";

  let { props }: ComponentRenderProps<{ label: string; action?: ActionPlan | ActionConfig }> = $props();
  const ui = getOpenUIContext();
  const formName = getFormName();
</script>

<button onclick={() => ui.triggerAction(props.label, formName, props.action)}>{props.label}</button>
