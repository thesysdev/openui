import type { ChartRow } from "../types";
import { toChartNumber } from "./chartValue";

export type StackGroups = Readonly<Partial<Record<string, string>>>;

export function getBarSlots(dataKeys: string[], stackGroups?: StackGroups): string[][] {
  const slots: string[][] = [];
  const groups = new Map<string, string[]>();
  for (const key of dataKeys) {
    const id = stackGroups && Object.hasOwn(stackGroups, key) ? stackGroups[key] : undefined;
    const existing = id === undefined ? undefined : groups.get(id);
    if (existing) {
      existing.push(key);
    } else {
      const slot = [key];
      slots.push(slot);
      if (id !== undefined) groups.set(id, slot);
    }
  }
  return slots;
}

type Segment = { key: string; from: number; to: number; rounded: boolean };

export function getBarSegments(row: ChartRow, keys: string[]): Segment[] {
  if (keys.length === 1) {
    const key = keys[0]!;
    return [{ key, from: 0, to: Number(row[key]) || 0, rounded: true }];
  }

  const segments: Segment[] = [];
  let positive = 0;
  let negative = 0;
  let lastPositive: Segment | undefined;
  let lastNegative: Segment | undefined;
  for (const key of keys) {
    const value = toChartNumber(row[key]) ?? 0;
    if (value > 0) {
      lastPositive = { key, from: positive, to: positive + value, rounded: false };
      positive = lastPositive.to;
      segments.push(lastPositive);
    } else if (value < 0) {
      lastNegative = { key, from: negative, to: negative + value, rounded: false };
      negative = lastNegative.to;
      segments.push(lastNegative);
    }
  }

  if (lastPositive) lastPositive.rounded = true;
  if (lastNegative) lastNegative.rounded = true;
  return segments;
}
