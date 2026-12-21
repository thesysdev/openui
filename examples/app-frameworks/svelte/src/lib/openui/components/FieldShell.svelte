<script lang="ts">
  import type { Snippet } from "svelte";
  import { Label } from "$lib/components/ui/label";

  let { id, label, required, error, children }: { id: string; label: string; required: boolean; error?: string; children: Snippet } =
    $props();
</script>

<div class="flex flex-col gap-2">
  <Label for={id}>{label}{required ? " *" : ""}</Label>
  {@render children()}
  {#if error}
    <p id="{id}-error" class="text-destructive text-sm">{error}</p>
  {/if}
</div>
