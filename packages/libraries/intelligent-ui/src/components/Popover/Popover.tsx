"use client";

import { useTheme } from "@openuidev/react-components";
import clsx from "clsx";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { names, popoverStyles } from "./popover.styles";

// Measures before paint in the browser; on the server, where there is nothing to measure, a plain
// effect, so React 18 doesn't warn that a layout effect does nothing there.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Space kept between the panel and the screen edge, and between the panel and its trigger. */
const EDGE = 12;
const GAP = 8;

export interface PopoverProps {
  /** What opens the panel: text, or an icon such as an info glyph. */
  trigger: ReactNode;
  /** The panel's content. */
  children: ReactNode;
}

/**
 * Opens a small, non-modal panel. Positioned from the panel's measured size
 * (before paint, so it never jumps): below the trigger, or above when there
 * is no room below and there is room above, and kept inside the screen.
 * Focus moves into the panel on open. Escape, or tabbing past the panel's
 * first or last control, closes it and returns focus to the trigger, so the
 * page's tab order continues from there; clicking elsewhere closes it too.
 * An icon-only trigger is named "Show details", which also names the panel.
 */
export function Popover({ trigger, children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const triggerId = `${id}-trigger`;
  const panelId = `${id}-panel`;
  // The panel is portaled out of any nested ThemeProvider, so it carries that provider's theme with it.
  const { portalThemeClassName } = useTheme();

  // An icon-only trigger has no text to name it (or the panel it labels). Measured after each new
  // trigger, which may still be streaming in.
  const [unnamed, setUnnamed] = useState(false);
  useBrowserLayoutEffect(() => setUnnamed(!button.current?.textContent?.trim()), [trigger]);

  const close = (refocus: boolean) => {
    setOpen(false);
    setAt(null);
    if (refocus) button.current?.focus({ preventScroll: true });
  };

  useBrowserLayoutEffect(() => {
    if (!open || !button.current || !panel.current) return;
    const r = button.current.getBoundingClientRect();
    const { width, height } = panel.current.getBoundingClientRect();
    const below = window.innerHeight - EDGE - r.bottom - GAP;
    const above = r.top - GAP - EDGE;
    // When it fits on neither side, it goes where there is more room and scrolls.
    const up = height > below && (height <= above || above > below);
    const maxHeight = Math.max(up ? above : below, 0);
    const top = up ? r.top - GAP - Math.min(height, maxHeight) : r.bottom + GAP;
    const left = Math.min(Math.max(EDGE, r.left), window.innerWidth - width - EDGE);
    setAt({ left: Math.max(EDGE, left), top, maxHeight });
  }, [open]);

  useEffect(() => {
    if (at) panel.current?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) close(false);
    };
    const onKey = (event: KeyboardEvent) => {
      // Nested calendars and menus handle Escape first.
      if (event.key === "Escape" && !event.defaultPrevented) close(true);
    };
    const onScroll = (event: Event) => {
      // Capturing sees every scroll on the page, including a table or carousel inside the panel.
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      close(!!panel.current?.contains(document.activeElement));
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        id={triggerId}
        type="button"
        className={clsx(popoverStyles.trigger, names.trigger, unnamed && popoverStyles.iconTrigger)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={unnamed ? "Show details" : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={panelId}
            role="dialog"
            data-openui-overlay-root=""
            aria-labelledby={triggerId}
            tabIndex={-1}
            className={clsx(popoverStyles.panel, names.panel, portalThemeClassName)}
            // Measured first (hidden), then placed: see the layout effect above.
            style={
              at
                ? { left: at.left, top: at.top, maxHeight: at.maxHeight }
                : { left: 0, top: 0, visibility: "hidden" }
            }
            data-theme={
              button.current?.closest("[data-theme]")?.getAttribute("data-theme") ?? undefined
            }
            onKeyDown={(event) => {
              const root = panel.current;
              if (event.key !== "Tab" || !root) return;
              // Only real tab stops: a radio group or segmented control is one stop, its chosen option.
              const focusable = [
                ...root.querySelectorAll<HTMLElement>(
                  "a[href], button, input, select, textarea, [tabindex]:not([tabindex='-1'])",
                ),
              ].filter(
                (el) =>
                  el.tabIndex >= 0 &&
                  !el.matches(":disabled") &&
                  !(
                    el instanceof HTMLInputElement &&
                    el.type === "radio" &&
                    !el.checked &&
                    root.querySelector(`input[name="${CSS.escape(el.name)}"]:checked`)
                  ),
              );
              const first = focusable[0] ?? panel.current;
              const last = focusable[focusable.length - 1] ?? panel.current;
              const leaving = event.shiftKey
                ? document.activeElement === first || document.activeElement === panel.current
                : document.activeElement === last ||
                  (focusable.length === 0 && document.activeElement === panel.current);
              if (!leaving) return;
              event.preventDefault();
              close(true);
            }}
            onBlur={(event) => {
              const next = event.relatedTarget as Node | null;
              if (next && !panel.current?.contains(next) && next !== button.current) close(false);
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
