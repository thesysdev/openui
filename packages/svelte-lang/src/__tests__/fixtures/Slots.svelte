<script lang="ts">
  import {
    RendererContent,
    RendererQueryError,
    RendererRetry,
    RendererRoot,
    type RendererProps,
  } from "../../lib/index.js";
  import { library } from "./library.js";

  let props: Omit<RendererProps, "library"> = $props();
</script>

<RendererRoot {...props} {library}>
  <RendererContent />
  <RendererQueryError>Query failed</RendererQueryError>
  <RendererRetry>Retry</RendererRetry>
</RendererRoot>
