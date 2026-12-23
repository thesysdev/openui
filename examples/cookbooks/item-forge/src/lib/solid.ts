import type { BobPart } from "./bob";

export function isForgeSolid(parts: BobPart[]): boolean {
  return (
    parts.length > 0 &&
    parts.every((p) => p.watertight && (p.pieces ?? 1) === 1 && p.faces > 0)
  );
}
