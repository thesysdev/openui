<script lang="ts">
  import { getGetFieldValue, getFormName, useSetDefaultValue, type ComponentRenderProps } from "../../lib/index.js";

  // A field whose default value is persisted once streaming ends (react-ui's Select/Slider pattern).
  let { props }: ComponentRenderProps<{ name: string; initial?: string }> = $props();
  const getFieldValue = getGetFieldValue();
  const formName = getFormName();
  useSetDefaultValue({
    formName,
    componentType: "Defaulted",
    name: () => props.name,
    defaultValue: () => props.initial,
  });
</script>

<output data-name={props.name}>{(getFieldValue(formName(), props.name) as string | undefined) ?? "unset"}</output>
