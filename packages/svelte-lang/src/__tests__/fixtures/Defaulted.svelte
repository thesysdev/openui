<script lang="ts">
  import { getOpenUIContext, useSetDefaultValue, type ComponentRenderProps } from "../../lib/index.js";

  // A field whose default value is persisted once streaming ends (react-ui's Select/Slider pattern).
  let { props }: ComponentRenderProps<{ name: string; initial?: string }> = $props();
  const ui = getOpenUIContext();
  useSetDefaultValue({
    formName: () => ui.formName,
    componentType: "Defaulted",
    name: () => props.name,
    defaultValue: () => props.initial,
  });
</script>

<output data-name={props.name}>{(ui.getFieldValue(ui.formName, props.name) as string | undefined) ?? "unset"}</output>
