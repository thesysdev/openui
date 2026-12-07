<script module lang="ts">
  import { z } from "zod/v4";

  export const schema = z.object({
    text: z.string(),
  });
</script>

<script lang="ts">
  import type { ComponentRenderProps } from "@openuidev/svelte-lang";
  import { renderMarkdown } from "$lib/markdown";

  let { props }: ComponentRenderProps<typeof schema> = $props();

  const html = $derived(renderMarkdown(props.text ?? ""));
</script>

<div class="prose-chat">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- sanitized with DOMPurify -->
  {@html html}
</div>
