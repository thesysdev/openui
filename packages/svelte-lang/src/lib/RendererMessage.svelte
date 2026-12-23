<script lang="ts" generics="L extends Library">
  import { createOpenUIContext, setOpenUIContext } from "./context.svelte.js";
  import type { RendererProps } from "./renderer-props.js";
  import type { Library } from "./library.js";
  import { setRendererContext } from "./renderer-context.js";
  import { RendererRuntimeBinding, setRendererRuntime } from "./runtime.svelte.js";

  let props: RendererProps<L> = $props();

  // One renderer runtime per message and library (RendererRoot keys this on the library). The
  // props object itself is passed: its fields are read live.
  // svelte-ignore state_referenced_locally
  const message = new RendererRuntimeBinding(props);
  setRendererRuntime(message);
  setOpenUIContext(createOpenUIContext(message, () => props.library));

  const refresh = () => message.runtime.refresh();
  const query = {
    get isLoading() {
      return message.tree.isQueryLoading;
    },
    get errors() {
      return message.tree.queryErrors;
    },
    retry: () => message.runtime.retry(),
    get refresh() {
      return message.tree.hasQueries ? refresh : undefined;
    },
    get isRetrying() {
      return message.tree.queryErrors.length > 0 && message.tree.isQueryLoading;
    },
  };
  setRendererContext({
    get root() {
      return message.tree.root;
    },
    query,
    get queryLoader() {
      return props.queryLoader;
    },
  });
</script>

{@render props.children?.()}
