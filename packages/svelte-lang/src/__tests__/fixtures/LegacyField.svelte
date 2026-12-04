<script lang="ts">
  import { getOpenUIContext, getFormName, useSetDefaultValue, type ComponentRenderProps } from "../../lib/index.js";

  // A 0.4-style text field: the getter getFormName() returns is passed on as the form name (no
  // cast: the context methods accept it), writes skip the save callback while typing and save on
  // blur (react-ui's Input pattern).
  let { props }: ComponentRenderProps<{ name: string; initial?: string }> = $props();
  const ctx = getOpenUIContext();
  const formName = getFormName();
  useSetDefaultValue({
    formName,
    componentType: "LegacyField",
    name: () => props.name,
    defaultValue: () => props.initial,
  });
</script>

<input
  name={props.name}
  value={(ctx.getFieldValue(formName, props.name) as string | undefined) ?? ""}
  oninput={(event) =>
    ctx.setFieldValue(formName, "LegacyField", props.name, event.currentTarget.value, false)}
  onblur={(event) =>
    ctx.setFieldValue(formName, "LegacyField", props.name, event.currentTarget.value, true)}
/>
<button onclick={() => ctx.triggerAction(`Submit ${props.name}`, formName)}>Submit {props.name}</button>
