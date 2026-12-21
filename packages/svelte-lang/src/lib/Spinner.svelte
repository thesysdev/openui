<script lang="ts">
  // Default query loader: a small spinner pinned to the top-right corner.
</script>

<div role="status" aria-label="Loading data" class="openui-spinner"></div>

<style>
  .openui-spinner {
    position: absolute;
    top: 8px;
    right: 8px;
    width: 16px;
    height: 16px;
    border: 2px solid #e5e7eb;
    border-top-color: #3b82f6;
    border-radius: 50%;
    animation: openui-spin 0.6s linear infinite;
    z-index: 10;
  }

  @keyframes openui-spin {
    0% {
      transform: rotate(0deg);
    }
    100% {
      transform: rotate(360deg);
    }
  }
</style>
