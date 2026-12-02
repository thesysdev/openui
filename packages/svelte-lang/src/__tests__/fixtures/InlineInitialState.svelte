<script lang="ts">
  import Renderer from "../../lib/Renderer.svelte";
  import { library } from "./library.js";

  // A typical host: restores saved state when there is some, else an empty object.
  let {
    response,
    isStreaming,
    saved,
    onStateUpdate,
  }: {
    response: string;
    isStreaming: boolean;
    saved?: Record<string, unknown>;
    onStateUpdate: (state: Record<string, unknown>) => void;
  } = $props();
</script>

<Renderer {library} {response} {isStreaming} initialState={saved ?? {}} {onStateUpdate} />
