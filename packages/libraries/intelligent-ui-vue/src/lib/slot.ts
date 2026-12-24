import type { ComponentRenderProps } from "@openuidev/vue-lang";
import type { VNodeChild } from "vue";
import { inlineText } from "../components/Markdown/inline";

/** A slot's value: text with Markdown, a component, or a list of components. */
export const renderSlot = (
  value: unknown,
  renderNode: ComponentRenderProps["renderNode"],
): VNodeChild =>
  typeof value === "string" || typeof value === "number"
    ? inlineText(String(value))
    : renderNode(Array.isArray(value) ? value.flat() : value);
