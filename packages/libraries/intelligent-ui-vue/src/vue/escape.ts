import { onScopeDispose, watch } from "vue";

/**
 * Escape closes what is open and nothing behind it. reka-ui and the library's Popover listen on the
 * window, in the order they were opened, so a Popover would close before the menu inside it. This
 * hears the key first and marks it used; a menu inside a calendar listens with `capture`, before it.
 */
export function useEscape(open: () => boolean, close: () => void, capture = false) {
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    close();
  };
  const unlisten = () => {
    if (typeof document !== "undefined") document.removeEventListener("keydown", onKey, capture);
  };
  watch(
    open,
    (isOpen) => {
      if (isOpen) document.addEventListener("keydown", onKey, capture);
      else unlisten();
    },
    { immediate: true },
  );
  onScopeDispose(unlisten);
}

/** Where a menu or calendar goes: into the panel around its field, or the page. */
export const overlayRoot = (field?: Element | null): Element =>
  field?.closest("[data-openui-overlay-root]") ?? document.body;
