import type { ElementNode } from "@openuidev/lang-core";
import type { ComponentRenderProps } from "@openuidev/vue-lang";
import { inline } from "../../common/components/Markdown/parse";
import { definitions } from "../../common/lib/definitions";
import { isElement } from "../../common/lib/schemas";
import { str } from "../../common/shared/text";
import { list, listItem, type ListEntry, type ListItemProps } from "../../components/List/List";
import { bind } from "../bind";

type ItemProps = { title?: unknown; description?: unknown; marker?: unknown; children?: unknown };
type Render = ComponentRenderProps["renderNode"];

/** A ListItem's evaluated properties, as the list draws them. */
const itemView = (props: ItemProps, renderNode: Render): ListItemProps => {
  const { title, description, marker, children } = props;
  return {
    title: inline(str(title)),
    description: description ? inline(str(description)) : undefined,
    marker: typeof marker === "string" ? marker : undefined,
    content: children
      ? {
          draw: () => renderNode(children),
          several: Array.isArray(children) && children.length > 1,
        }
      : undefined,
  };
};

// Drawn by List; on its own it shows its content.
export const ListItem = bind(
  definitions.ListItem,
  (p) => () => listItem(itemView(p.props, p.renderNode)),
);

const isItem = (value: unknown): value is ElementNode =>
  isElement(value) && value.typeName === "ListItem";

export const List = bind(definitions.List, (p) => () => {
  const { items, marker, timeline } = p.props;
  const entries = ((Array.isArray(items) ? items.flat() : []) as unknown[]).map(
    (item): ListEntry =>
      item == null
        ? null
        : isItem(item)
          ? { item: itemView(item.props, p.renderNode) }
          : isElement(item)
            ? { draw: () => p.renderNode(item) }
            : { text: inline(str(item)) },
  );
  return list({ entries, marker, timeline });
});
