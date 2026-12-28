import { clsx } from "clsx";
import { h, type VNodeChild } from "vue";
import { listStyles, names } from "../../common/components/List/list.styles";
import { plainText, type Inline } from "../../common/components/Markdown/parse";
import { isLucideIconName } from "../../common/react-components/icons";
import { Icon } from "../Icon/Icon";
import { drawInline } from "../Markdown/inline";

export interface ListItemProps {
  title: Inline[];
  description?: Inline[];
  /** Replaces the bullet or number, e.g. a time, an emoji or a step letter. */
  marker?: string;
  /** Nested content under the item, and whether it is more than one thing. */
  content?: { draw: () => VNodeChild; several: boolean };
}

/** An entry of a list: a ListItem, a line of text, or another component. */
export type ListEntry =
  { item: ListItemProps } | { text: Inline[] } | { draw: () => VNodeChild } | null;

/** A list entry with a title, an optional description and nested content. In a List, its marker replaces the bullet. */
export const listItem = ({ title, description, content }: ListItemProps) => (
  <div class={names.body}>
    <div class={clsx(listStyles.title, names.title)}>{drawInline(title)}</div>
    {description ? (
      <div class={clsx(listStyles.description, names.description)}>{drawInline(description)}</div>
    ) : null}
    {content ? (
      <div class={clsx(listStyles.children, names.children, content.several && listStyles.stack)}>
        {content.draw()}
      </div>
    ) : null}
  </div>
);

const customMarker = (entry: ListEntry) => (entry && "item" in entry && entry.item.marker) || null;

// A row reads in its text's direction, whatever its marker ("D5") says.
function rowDir(entry: ListEntry) {
  const text = !entry || "draw" in entry ? [] : "item" in entry ? entry.item.title : entry.text;
  const letter = /\p{L}/u.exec(plainText(text))?.[0];
  return letter
    ? /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(letter)
      ? "rtl"
      : "ltr"
    : undefined;
}

const isStep = (marker: string | null) => !!marker && /^[0-9A-Za-z]{1,2}$/.test(marker);

export interface ListProps {
  entries: ListEntry[];
  marker?: "bullet" | "number" | "none" | null;
  /** Joins the markers with a line. */
  timeline?: boolean | null;
}

/**
 * A text list: bullets, numbers or no marker; a per-item marker (a time, an emoji, a step letter)
 * from ListItem; and a timeline that joins the markers.
 */
export function list({ entries, timeline, ...props }: ListProps) {
  const marker = props.marker ?? "bullet";
  const markers = entries.map(customMarker);
  const wide = markers.some((custom) => !!custom && custom.length > 2);
  const chips = markers.some(isStep);
  const pairs = markers.some((custom) => isStep(custom) && custom!.length > 1);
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
  return h(
    marker === "number" ? "ol" : "ul",
    {
      class: clsx(
        listStyles.root,
        names.root,
        names.marker[marker],
        listStyles.layout[layout],
        listStyles.spacing[timeline ? "timeline" : "plain"],
        timeline && names.timeline,
        wide && names.wide,
      ),
    },
    entries.map((entry, i) => {
      if (!entry) return null;
      const custom = markers[i];
      // In a list with long markers ("D1–2"), a short one ("D5") is a label like the rest, not a chip.
      const step = isStep(custom) && !wide;
      const icon = !step && !!custom && isLucideIconName(custom);
      const rich = "item" in entry && !!(entry.item.description || entry.item.content);
      return (
        <li
          key={i}
          dir={rowDir(entry)}
          class={clsx(
            listStyles.row,
            names.row,
            rich && [listStyles.rich, names.rich],
            rich && !timeline && listStyles.richSpacing,
            timeline && listStyles.timelineRow,
            line && listStyles.line,
          )}
        >
          <span
            class={clsx(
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
              <span class={clsx(listStyles.chip, names.chip)}>{custom}</span>
            ) : icon ? (
              // A zero-width space gives an icon the text markers' baseline.
              [
                "\u200b",
                <Icon name={custom} size="sm" {...{ role: "img", "aria-label": custom }} />,
              ]
            ) : (
              (custom ?? (marker === "number" ? i + 1 : null))
            )}
          </span>
          {"item" in entry ? (
            listItem(entry.item)
          ) : (
            <div class={names.body}>{"text" in entry ? drawInline(entry.text) : entry.draw()}</div>
          )}
        </li>
      );
    }),
  );
}
