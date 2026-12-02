/** Ported from react-lang 1.2.0 Renderer.tsx:169-215. */
import { isElementNode } from "../parser/types";

/**
 * True when two values render the same: equal plain data, with elements compared on what a
 * renderer reads (typeName, statementId, componentId, props). `partial` is skipped: the parser sets it on
 * every element of a pass, so it flips for finished elements while later ones stream.
 */
export function rendersSame(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  // Deeper than any program builds, e.g. a cyclic value from a library function: re-render
  if (depth > 64) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!rendersSame(a[i], b[i], depth + 1)) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  // Only real elements: plain data may have `type: "element"` too
  if (isElementNode(a) || isElementNode(b)) {
    return (
      isElementNode(a) &&
      isElementNode(b) &&
      a.typeName === b.typeName &&
      a.statementId === b.statementId &&
      a.componentId === b.componentId &&
      rendersSame(a.props, b.props, depth + 1)
    );
  }
  // Class instances (dates, maps, values from library functions) compare by identity
  const proto = Object.getPrototypeOf(a);
  if (proto !== Object.getPrototypeOf(b) || (proto !== Object.prototype && proto !== null)) {
    return false;
  }
  // Same keys in the same order: components may iterate an object's keys
  const keys = Object.keys(a);
  const keysB = Object.keys(b);
  if (keys.length !== keysB.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (k !== keysB[i]) return false;
    if (
      !rendersSame((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], depth + 1)
    ) {
      return false;
    }
  }
  return true;
}
