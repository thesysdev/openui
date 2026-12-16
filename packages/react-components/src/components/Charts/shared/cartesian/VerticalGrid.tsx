"use client";

import React from "react";
import type { NumericXTick } from "../../utils/layoutNumericXTicks";

interface VerticalGridProps {
  ticks: NumericXTick[];
  chartHeight: number;
  className?: string;
  lineClassName?: string;
}

export const VerticalGrid: React.FC<VerticalGridProps> = ({
  ticks,
  chartHeight,
  className,
  lineClassName,
}) => (
  <g className={className}>
    {ticks.map(({ value, x }) => (
      <line className={lineClassName} key={value} x1={x} x2={x} y1={0} y2={chartHeight} />
    ))}
  </g>
);
