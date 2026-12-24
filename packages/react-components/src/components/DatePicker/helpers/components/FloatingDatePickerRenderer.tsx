"use client";

import { autoUpdate, flip, offset, shift, useFloating } from "@floating-ui/react-dom";
import clsx from "clsx";
import { ChevronDown } from "lucide-react";
import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMultipleRefs } from "../../../../hooks/useMultipleRefs";
import { useTheme } from "../../../ThemeProvider";
import { datePickerStyles, names } from "../../datePicker.styles";
import { useDatePicker } from "../context/DatePickerContext";
import { formatDateRange, formatSingleDate } from "../utils/helperFn";
import { DatepickerRenderer } from "./DatePickerRenderer";

const FloatingDateInput = () => {
  const styles = datePickerStyles;
  const { mode, selectedDate, selectedRange, isOpen, setIsOpen } = useDatePicker();
  const hasSelectedDate =
    mode === "single"
      ? !!selectedDate
      : !!(selectedRange && selectedRange.from && selectedRange.to);

  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      className={clsx(styles.trigger, names.trigger)}
      data-state={isOpen ? "open" : "closed"}
      data-placeholder={!hasSelectedDate || undefined}
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      onClick={(e) => {
        e.stopPropagation();
        setIsOpen(!isOpen);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        setIsOpen(!isOpen);
      }}
    >
      <span className={clsx(styles.text, names.text)}>
        {mode === "single" ? formatSingleDate(selectedDate) : formatDateRange(selectedRange)}
      </span>
      <ChevronDown size={16} className={clsx(styles.icon, names.icon)} />
    </button>
  );
};

const FloatingDatePicker = forwardRef<HTMLDivElement>((_, ref) => {
  const { isOpen } = useDatePicker();
  const styles = datePickerStyles;
  // Inside an enclosing panel the calendar stays in it, placed against the viewport so it is not clipped.
  const [portalRoot, setPortalRoot] = useState<Element | null>(null);
  const nested = portalRoot?.hasAttribute("data-openui-overlay-root");
  const { portalThemeClassName } = useTheme();

  const {
    refs: { setFloating, setReference },
    floatingStyles,
  } = useFloating({
    strategy: nested ? "fixed" : "absolute",
    placement: "bottom-start",
    whileElementsMounted: autoUpdate,
    middleware: [offset(5), flip(), nested && shift({ padding: 8 })],
  });

  const reference = useCallback(
    (node: HTMLDivElement | null) => {
      setReference(node);
      setPortalRoot(node ? (node.closest("[data-openui-overlay-root]") ?? document.body) : null);
    },
    [setReference],
  );
  const floatingRef = useMultipleRefs(setFloating, ref);

  if (!isOpen || typeof document === "undefined") {
    return null;
  }

  return (
    <>
      <div ref={reference} className={clsx(styles.reference, names.reference)} />
      {portalRoot &&
        createPortal(
          <div
            ref={floatingRef}
            style={floatingStyles}
            className={clsx(styles.content, names.content, portalThemeClassName)}
          >
            <div className={clsx(styles.menu, names.menu)}>
              <DatepickerRenderer />
            </div>
          </div>,
          portalRoot,
        )}
    </>
  );
});

export const FloatingDatePickerRenderer = ({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) => {
  const { isOpen, setIsOpen, mode } = useDatePicker();
  const styles = datePickerStyles;
  const menuRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleInteraction = (e: MouseEvent | TouchEvent) => {
      const targetNode = e.target as Node;
      if (menuRef.current?.contains(targetNode) || containerRef.current?.contains(targetNode)) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // An Escape the month or year menu already used closes only that menu.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setIsOpen(false);
      containerRef.current?.querySelector<HTMLElement>(`.${names.trigger}`)?.focus();
    };

    document.body.addEventListener("mousedown", handleInteraction);
    document.body.addEventListener("touchstart", handleInteraction);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.removeEventListener("mousedown", handleInteraction);
      document.body.removeEventListener("touchstart", handleInteraction);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, setIsOpen]);

  return (
    <div
      ref={containerRef}
      className={clsx(styles.root, names.root, names.mode[mode], className)}
      style={style}
    >
      <FloatingDateInput />
      <FloatingDatePicker ref={menuRef} />
    </div>
  );
};
