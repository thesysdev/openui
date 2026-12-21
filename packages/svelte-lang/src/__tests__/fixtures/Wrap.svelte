<script lang="ts">
  import { getOpenUIContext, setOpenUIContext, type ComponentRenderProps } from "../../lib/index.js";
  import { probes } from "./probes.js";

  // Wraps the context for its children: the spread keeps every member, triggerAction is wrapped
  let { props, renderNode }: ComponentRenderProps<{ children?: unknown[] }> = $props();
  const ui = getOpenUIContext();
  setOpenUIContext({
    ...ui,
    triggerAction: (...args) => {
      probes.wrapped.push(args[0]);
      return ui.triggerAction(...args);
    },
  });
</script>

<section>{@render renderNode(props.children)}</section>
