<script lang="ts" generics="L extends Library">
  import { createOpenUIContext, setOpenUIContext } from "./context.svelte.js";
  import type { RendererProps } from "./index.js";
  import type { Library } from "./library.js";
  import { setRendererContext } from "./renderer-context.js";
  import { useRendererRuntime, setRendererRuntime } from "./runtime.svelte.js";

  let { props }: { props: RendererProps<L> } = $props();

  // One renderer runtime per message and library (RendererRoot keys this on the library). The
  // props object itself is passed: its fields are read live. LibraryActionEvent<L> is the
  // runtime's ActionEvent, narrowed.
  // svelte-ignore state_referenced_locally
  const message = useRendererRuntime(props as RendererProps);
  setRendererRuntime(message);
  setOpenUIContext(createOpenUIContext(message, () => props.library));

  const query = {
    get isLoading() {
      return message.tree.isQueryLoading;
    },
    get errors() {
      return message.tree.queryErrors;
    },
    retry: () => message.runtime.retry(),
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
