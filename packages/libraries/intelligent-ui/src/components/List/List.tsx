import { isLucideIconName } from "@openuidev/react-components";
import clsx from "clsx";
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { Icon } from "../Icon";
import { listStyles, names } from "./list.styles";

export interface ListItemProps {
  title: ReactNode;
  description?: ReactNode;
  /** Replaces the bullet or number, e.g. a time, an emoji or a step letter. */
  marker?: string | null;
  /** Nested content under the item. */
  children?: ReactNode;
}

/** A list entry with a title, an optional description and nested content. In a List, its marker replaces the bullet. */
function ListItem({ title, description, children }: ListItemProps) {
  return (
    <div className={names.body}>
      <div className={clsx(listStyles.title, names.title)}>{title}</div>
      {description != null ? (
        <div className={clsx(listStyles.description, names.description)}>{description}</div>
      ) : null}
      {children !== undefined ? (
        <div
          className={clsx(
            listStyles.children,
            names.children,
            Children.toArray(children).length > 1 && listStyles.stack,
          )}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

const isListItem = (item: ReactNode): item is ReactElement<ListItemProps> =>
  isValidElement(item) && item.type === ListItem;

const customMarker = (item: ReactNode) =>
  isListItem(item) && typeof item.props.marker === "string" && item.props.marker
    ? item.props.marker
    : null;

const textOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : Array.isArray(node)
      ? node.map(textOf).join("")
      : isListItem(node)
        ? textOf(node.props.title)
        : isValidElement<{ children?: ReactNode }>(node)
          ? textOf(node.props.children)
          : "";

// A row reads in its text's direction, whatever its marker ("D5") says.
const rowDir = (item: ReactNode) => {
  const letter = /\p{L}/u.exec(textOf(item))?.[0];
  return letter
    ? /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(letter)
      ? "rtl"
      : "ltr"
    : undefined;
};

const isStep = (marker: string | null) => !!marker && /^[0-9A-Za-z]{1,2}$/.test(marker);

export interface ListProps {
  /** Each entry is plain content or a ListItem. */
  items: ReactNode[];
  marker?: "bullet" | "number" | "none";
  /** Joins the markers with a line. */
  timeline?: boolean;
}

/**
 * A text list: bullets, numbers or no marker; a per-item marker (a time, an
 * emoji, a step letter) from ListItem; and a timeline that joins the markers.
 * It stays the kit's own: react-components' ListBlock is a list of rows (an
 * icon or thumbnail, a divider, a click), with none of these.
 */
function List({ items, marker: markerProp, timeline }: ListProps) {
  const marker = markerProp ?? "bullet";
  const wide = items.some(
    (item) =>
      isListItem(item) && typeof item.props.marker === "string" && item.props.marker.length > 2,
  );
  const chips = items.some((item) => isStep(customMarker(item)));
  const pairs = items.some((item) => isStep(customMarker(item)) && customMarker(item)!.length > 1);
  const layout = wide
    ? timeline
      ? "wideTimeline"
      : "wide"
    : chips
      ? pairs
        ? "pairLane"
        : "lane"
      : marker === "none"
        ? "stack"
        : marker === "bullet" && !timeline
          ? "dots"
          : "lane";
  const line = timeline && (marker !== "none" || wide);
  const Tag = marker === "number" ? "ol" : "ul";
  return (
    <Tag
      className={clsx(
        listStyles.root,
        names.root,
        names.marker[marker],
        listStyles.layout[layout],
        listStyles.spacing[timeline ? "timeline" : "plain"],
        timeline && names.timeline,
        wide && names.wide,
      )}
    >
      {items.map((item, i) => {
        if (item == null) return null;
        const custom = customMarker(item);
        // In a list with long markers ("D1–2"), a short one ("D5") is a label like the rest, not a chip.
        const step = isStep(custom) && !wide;
        const icon = !step && !!custom && isLucideIconName(custom);
        const rich =
          isListItem(item) && (item.props.description != null || item.props.children !== undefined);
        return (
          <li
            key={i}
            dir={rowDir(item)}
            className={clsx(
              listStyles.row,
              names.row,
              rich && [listStyles.rich, names.rich],
              rich && !timeline && listStyles.richSpacing,
              timeline && listStyles.timelineRow,
              line && listStyles.line,
            )}
          >
            <span
              className={clsx(
                listStyles.markerCell,
                names.markerCell,
                !custom &&
                  marker === "none" && [listStyles.markerKind.hidden, names.markerKind.hidden],
                !custom &&
                  marker === "bullet" &&
                  !(wide && timeline) && [listStyles.markerKind.dot, names.markerKind.dot],
                marker === "number" &&
                  !wide &&
                  (!custom || step) && [listStyles.markerKind.number, names.markerKind.number],
                step && names.markerKind.chip,
                // A wide list's markers are left-aligned labels. An item without one keeps the lane
                // (and, on a timeline, the dot) so it lines up with its neighbours.
                (wide ? marker !== "none" || custom : custom && !step) && [
                  listStyles.markerKind.text,
                  names.markerKind.text,
                  timeline && wide && listStyles.timeDot,
                ],
              )}
              aria-hidden={!custom}
            >
              {step ? (
                <span className={clsx(listStyles.chip, names.chip)}>{custom}</span>
              ) : icon ? (
                <>
                  {/* A zero-width space gives an icon the text markers' baseline. */}
                  {"\u200b"}
                  <Icon name={custom} size="sm" role="img" aria-label={custom} />
                </>
              ) : (
                (custom ?? (marker === "number" ? i + 1 : null))
              )}
            </span>
            {isListItem(item) ? item : <div className={names.body}>{item}</div>}
          </li>
        );
      })}
    </Tag>
  );
}

export { List, ListItem };
