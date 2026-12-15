"use client";

import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { moveRadio } from "../../shared/radioKeys";
import { tokens } from "../../shared/tokens";
import { useThemeMode } from "../../shared/useThemeMode";
import { Button } from "../Button";
import { names, segmentedControlStyles } from "./segmentedControl.styles";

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
}

/** A pill track: a radiogroup whose options are the kit's buttons, the chosen one a raised pill. */
export function SegmentedControl({ options, value, onChange, block }: SegmentedControlProps) {
  // A canvas pill reads on light; on dark it would sink below its track, so it lifts to a stronger surface.
  const fill =
    useThemeMode() === "dark"
      ? { ["--_openui-intelligent-segment-fill" as string]: tokens.surfaceStrong }
      : undefined;
  const track = useRef<HTMLDivElement>(null);
  // Options scrolled out of a narrow track: the side they are on fades.
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setMore((m) => (m.start === start && m.end === end ? m : { start, end }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resize?.disconnect();
    };
  }, [options.length]);

  useEffect(() => {
    const el = track.current;
    const chosen = el?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!el || !chosen) return;
    const t = el.getBoundingClientRect();
    const c = chosen.getBoundingClientRect();
    // Clear of the fade (28px) on the side it scrolls in from.
    if (c.left < t.left) el.scrollLeft += c.left - t.left - 32;
    else if (c.right > t.right) el.scrollLeft += c.right - t.right + 32;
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
