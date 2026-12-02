<script lang="ts">
  import {
    getFormName,
    getTriggerAction,
    type ActionConfig,
    type ActionPlan,
    type ComponentRenderProps,
  } from "../../lib/index.js";

  let { props }: ComponentRenderProps<{ label: string; action?: ActionPlan | ActionConfig }> = $props();
  const triggerAction = getTriggerAction();
  const formName = getFormName();
</script>

<button onclick={() => triggerAction(props.label, formName(), props.action)}>{props.label}</button>
