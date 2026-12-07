<script lang="ts">
  import { getFormName, getOpenUIContext, type ComponentRenderProps } from "../../lib/index.js";
  import { liveSchema } from "./live.schema.js";

  // Reads every documented context field through one object, in markup (each read is live).
  let { props }: ComponentRenderProps<typeof liveSchema> = $props();
  const ui = getOpenUIContext();
  const formName = getFormName();
</script>

<output
  data-streaming={ui.isStreaming}
  data-loading={ui.isQueryLoading}
  data-form={formName ?? "-"}
  data-value={props.field ? ((ui.getFieldValue(formName, props.field) as string) ?? "-") : "-"}
></output>
