"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { moveRadio } from "../../shared/radioKeys";
import { tokens } from "../../shared/tokens";
import { useThemeMode } from "../../shared/useThemeMode";
import { Button } from "../Button";
import { names, segmentedControlStyles } from "./segmentedControl.styles";

/** Scrolls the chosen option clear of the fade (28px) on the side it is hidden. */
function reveal(el: HTMLElement) {
  const chosen = el.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!chosen) return;
  const t = el.getBoundingClientRect();
  const c = chosen.getBoundingClientRect();
  if (c.left < t.left) el.scrollLeft += c.left - t.left - 32;
  else if (c.right > t.right) el.scrollLeft += c.right - t.right + 32;
}

export interface SegmentedOption {
  value: string;
  label: string;
}

export interface SegmentedControlProps {
  options: SegmentedOption[];
  /** The chosen option's value. */
  value: string;
  onChange: (value: string) => void;
  /** Fills the width of its column. */
  block?: boolean;
  label?: string;
}

/** A pill track: a radiogroup whose options are the kit's buttons, the chosen one a raised pill. */
export function SegmentedControl({
  options,
  value,
  onChange,
  block,
  label,
}: SegmentedControlProps) {
  // A canvas pill reads on light; on dark it would sink below its track, so it lifts to a stronger surface.
  const fill =
    useThemeMode() === "dark"
      ? { ["--_openui-intelligent-segment-fill" as string]: tokens.surfaceStrong }
      : undefined;
  const track = useRef<HTMLDivElement>(null);
  // Options scrolled out of a narrow track: the side they are on fades.
  const [more, setMore] = useState({ start: false, end: false });
  const handAt = useRef(0);
  const optionKey = options.map((o) => o.label).join("\n");

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    // Wheel or touch scrolling, and its momentum, holds the track where the user left it.
    const byHand = () => Date.now() - handAt.current < 1000;
    const hand = () => (handAt.current = Date.now());
    let width = el.clientWidth;
    const update = () => {
      if (byHand()) hand();
      // Fades are drawn left and right; a right-to-left track counts scrollLeft from 0 down to -max.
      const max = el.scrollWidth - el.clientWidth;
      const x = getComputedStyle(el).direction === "rtl" ? el.scrollLeft + max : el.scrollLeft;
      const start = x > 1;
      const end = x < max - 1;
      setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
    };
    const resized = () => {
      if (el.clientWidth !== width && !byHand()) reveal(el);
      width = el.clientWidth;
      update();
    };
    if (!byHand()) reveal(el);
    update();
    el.addEventListener("scroll", update, { passive: true });
    for (const e of ["wheel", "touchstart", "touchmove"]) {
      el.addEventListener(e, hand, { passive: true });
    }
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resized);
    resize?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      for (const e of ["wheel", "touchstart", "touchmove"]) {
        el.removeEventListener(e, hand);
      }
      resize?.disconnect();
    };
  }, [optionKey]);

  useEffect(() => {
    if (track.current) reveal(track.current);
  }, [value]);

  const chosen = options.some((o) => o.value === value);
  return (
    <div
      ref={track}
      className={clsx(
        segmentedControlStyles.root,
        names.root,
        block && [segmentedControlStyles.block, names.block],
        more.start && more.end
          ? [segmentedControlStyles.moreBoth, names.moreBoth]
          : more.start
            ? [segmentedControlStyles.moreStart, names.moreStart]
            : more.end && [segmentedControlStyles.moreEnd, names.moreEnd],
      )}
      style={fill}
      role="radiogroup"
      aria-label={label?.trim() || options.map((option) => option.label).join(", ")}
      onKeyDown={moveRadio}
    >
      {options.map((o, i) => (
        <Button
          key={`${o.value}-${i}`}
          variant="ghost"
          size="sm"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value || (!chosen && i === 0) ? 0 : -1}
          className={clsx(segmentedControlStyles.option, names.option)}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}
