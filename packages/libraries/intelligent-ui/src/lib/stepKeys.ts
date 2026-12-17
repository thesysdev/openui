import { useParseResult } from "@openuidev/react-lang";
import { useMemo } from "react";

const defaults = new Map(
  Object.entries({
    Input: "Input",
    TextArea: "Text",
    Checkbox: "Checkbox",
    Select: "Select",
    DatePicker: "Date",
    Slider: "Slider",
    RadioGroup: "Choice",
    SegmentedControl: "Choice",
    Timer: "Timer",
  }),
);

function literal(value: unknown) {
  if (typeof value === "string") return value;
  if (
    value &&
    typeof value === "object" &&
    "k" in value &&
    value.k === "Str" &&
    "v" in value &&
    typeof value.v === "string"
  )
    return value.v;
  return undefined;
}

// Count fields in earlier inline steps even when restoring directly on a later step.
// Walk mapped props only once; a conditional's raw calls also contain the same children in args.
export function usePreviousKeys(id: string | undefined, kind: "Form" | "Timer") {
  const result = useParseResult();
  return useMemo(() => {
    if (!id) return;
    const reserved = new Set<string>();
    const seen = new Set<object>();
    function visit(value: unknown, inside = false): boolean {
      if (!value || typeof value !== "object" || seen.has(value)) return false;
      seen.add(value);
      const node = value as Record<string, unknown>;
      const type =
        node.k === "Comp" ? node.name : node.type === "element" ? node.typeName : undefined;
      if (typeof type === "string") {
        if (node.componentId === id) return true;
        const props = (node.mappedProps ?? node.props ?? {}) as Record<string, unknown>;
        const inline = !node.statementId && String(node.componentId).includes(".");
        if (type === "Form") inside = inline;
        const fallback = defaults.get(type);
        if (inline && fallback && (kind === "Form" ? inside : !inside && type === "Timer")) {
          const label = literal(props.label) || literal(props.placeholder) || fallback;
          let key = label;
          for (let n = 2; reserved.has(key); n++) key = label + " " + n;
          reserved.add(key);
        }
        return visit(props, inside);
      }
      return Object.values(node).some((child) => visit(child, inside));
    }
    if (visit(result?.rootExpression ?? result?.root) && reserved.size) return reserved;
    return undefined;
  }, [result, id, kind]);
}
