"use client";

import React from "react";
import type { NumericXTick } from "../../../utils/layoutNumericXTicks";

interface NumericXAxisProps {
  ticks: NumericXTick[];
  height: number;
  className?: string;
  tickClassName?: string;
}

export const NumericXAxis: React.FC<NumericXAxisProps> = ({
  ticks,
  height,
  className,
  tickClassName,
}) => (
  <g className={className}>
    {ticks.map(({ value, x, label, anchor }) => (
      <text
        key={value}
        className={tickClassName}
        x={x}
        y={height / 2}
        textAnchor={anchor}
        dominantBaseline="middle"
      >
        {label}
      </text>
    ))}
  </g>
);
