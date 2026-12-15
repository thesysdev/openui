"use client";

import clsx from "clsx";
import { useEffect, useId, useRef, useState } from "react";
import { numberText } from "../../shared/text";
import { fieldStyles } from "../Field/field.styles";
import { names, sliderStyles, THUMB } from "./slider.styles";

export interface SliderMark {
  value: number;
  label: string;
}

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  label?: string;
  /** Formats the value: a currency sign goes before it ("$5"), anything else after ("45%"). */
  unit?: string;
  /** Labels under the track. */
  marks?: SliderMark[];
}

/** A range with its label and value above, and optional marks under the track. */
export function Slider({
  value: rawValue,
  onChange,
  min: minProp,
  max: maxProp,
  step: stepProp,
  label,
  unit: unitProp,
  marks: marksProp,
}: SliderProps) {
  const min = Number.isFinite(minProp) ? minProp : 0;
  const max = Number.isFinite(maxProp) && maxProp > min ? maxProp : min + 100;
  const step = stepProp && stepProp > 0 ? stepProp : 1;
  const value = Number.isFinite(rawValue) ? Math.min(max, Math.max(min, rawValue)) : min;
  const unit = unitProp ?? "";
  const prefix = /^[$€£¥₹]/.test(unit);
  // The readout shows what the value really is, even outside min..max where the thumb stops.
  const shown = Number.isFinite(rawValue) ? rawValue : value;
  const readout = prefix ? `${unit}${numberText(shown)}` : `${numberText(shown)}${unit}`;
  const marks = (marksProp ?? []).filter(
    (m) => m && Number.isFinite(m.value) && m.value >= min && m.value <= max,
  );
  const id = useId();
  const markRow = useRef<HTMLDivElement>(null);
  // Labels that would run into each other at this width wrap within their share of the track.
  const [crowded, setCrowded] = useState(false);
  const markKey = marks.map((m) => `${m.value}:${m.label}`).join("|");
  useEffect(() => {
    const el = markRow.current;
    const ctx = el && document.createElement("canvas").getContext("2d");
    if (!el || !ctx || marks.length < 2) return;
    const update = () => {
      const spans = [...el.children] as HTMLElement[];
      ctx.font = getComputedStyle(spans[0]).font;
      const boxes = spans
        .map((span) => {
          const x = span.offsetLeft;
          const w = ctx.measureText(span.textContent ?? "").width;
          const edge = span.dataset.edge;
          const left = edge === "start" ? x - 9 : edge === "end" ? x + 9 - w : x - w / 2;
          return { left, right: left + w };
        })
        .sort((a, b) => a.left - b.left);
      const next = boxes.some((b, i) => i > 0 && b.left < boxes[i - 1].right - 1);
      setCrowded((c) => (c === next ? c : next));
    };
    update();
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resize?.observe(el);
    return () => resize?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markKey, min, max]);
  return (
    <div className={clsx(sliderStyles.root, names.root)}>
      {(label || unitProp) && (
        <div className={clsx(sliderStyles.head, names.head)}>
          <label htmlFor={id} className={clsx(fieldStyles.label, sliderStyles.label, names.label)}>
            {label}
          </label>
          <output htmlFor={id} className={clsx(sliderStyles.output, names.output)}>
            {readout}
          </output>
        </div>
      )}
      <input
        id={id}
        className={clsx(sliderStyles.range, names.range)}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label ? undefined : "Value"}
        aria-valuetext={readout}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {marks.length > 0 && (
        <div
          ref={markRow}
          className={clsx(sliderStyles.marks, names.marks)}
          data-crowded={crowded || undefined}
          aria-hidden
        >
          {marks.map((m, i) => {
            const at = (m.value - min) / (max - min);
            const edge = at <= 0.02 ? "start" : at >= 0.98 ? "end" : undefined;
            const room = Math.min(
              ...marks.map((o) => Math.abs(o.value - m.value) / (max - min)).filter((d) => d > 0),
            );
            const share = edge ? `${room / 2} + 9px` : `${room}`;
            return (
              <span
                key={i}
                className={clsx(sliderStyles.mark, names.mark)}
                data-edge={edge}
                style={{
                  left: `calc(${THUMB} / 2 + (100% - ${THUMB}) * ${at})`,
                  maxWidth:
                    crowded && Number.isFinite(room)
                      ? `calc((100% - ${THUMB}) * ${share})`
                      : undefined,
                }}
              >
                {m.label}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
