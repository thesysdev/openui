import { clsx } from "clsx";
import { defineComponent, type VNodeChild } from "vue";
import { markdownStyles, names } from "../../common/components/Markdown/markdown.styles";
import { blocks, gapBefore, TASK, type Block } from "../../common/components/Markdown/parse";
import { autoDir } from "../../common/shared/dir";
import { Code } from "../Code/Code";
import { dataTable } from "../DataTable";
import { inlineText } from "./inline";

function drawBlock(b: Block, k: string, gap: ReturnType<typeof gapBefore>): VNodeChild {
  const block = clsx(markdownStyles.block, names.block, gap && markdownStyles.gap[gap]);
  switch (b.kind) {
    case "p":
      return (
        <p key={k} dir={autoDir(b.text)} class={block}>
          {inlineText(b.text, k)}
        </p>
      );
    case "quote":
      return (
        <blockquote
          key={k}
          dir={autoDir(b.text)}
          class={clsx(block, markdownStyles.quote, names.quote)}
        >
          {inlineText(b.text, k)}
        </blockquote>
      );
    case "h": {
      // Levels 5 and 6 look like 4 and keep their own rank.
      const level = Math.min(4, b.level) as 1 | 2 | 3 | 4;
      return (
        <div
          key={k}
          dir="auto"
          role="heading"
          aria-level={b.level + 1}
          class={clsx(
            block,
            markdownStyles.heading,
            names.heading,
            markdownStyles.headingLevel[level],
            names.headingLevel[level],
          )}
        >
          {inlineText(b.text, k)}
        </div>
      );
    }
    case "code":
      return (
        <div key={k} class={block}>
          <Code code={b.text} language={b.lang} />
        </div>
      );
    case "hr":
      return (
        <hr key={k} class={clsx(markdownStyles.rule, names.rule, gap && markdownStyles.gap[gap])} />
      );
    case "list": {
      const items = b.items.map((item, j) => (
        <li
          key={j}
          class={clsx(
            markdownStyles.listItem,
            names.listItem,
            b.ordered && markdownStyles.orderedItem,
          )}
          // A task item's box stands in for its bullet.
          style={TASK.test(item.text) ? { listStyleType: "none" } : undefined}
        >
          {inlineText(
            item.text.replace(TASK, (_, x) => (x === " " ? "☐ " : "☑ ")),
            `${k}-${j}`,
          )}
          {item.sub ? drawBlocks(item.sub) : null}
        </li>
      ));
      // The list takes its direction from its text, so its numbers sit on the padded side.
      const dir = autoDir(b.items.map((item) => item.text).join(" "));
      const list = clsx(block, markdownStyles.list, names.list);
      return b.ordered ? (
        // "^" makes Vue write the attribute: as a property, a start above 2147483647 turns negative.
        <ol key={k} {...{ "^start": b.start }} dir={dir} class={list}>
          {items}
        </ol>
      ) : (
        <ul key={k} dir={dir} class={list}>
          {items}
        </ul>
      );
    }
    case "table":
      return (
        <div key={k} class={clsx(block, names.tableScroll)}>
          {dataTable({
            columns: b.head,
            rows: b.rows,
            header: inlineText,
            cell: (value) => inlineText(String(value ?? "")),
            className: names.table,
          })}
        </div>
      );
  }
}

const drawBlocks = (text: string): VNodeChild[] =>
  blocks(text).map((b, i, all) => drawBlock(b, `b${i}`, gapBefore(all[i - 1], b)));

/**
 * Prose in the kit's rhythm: headings, lists, quotes, code, rules and | tables |. The kit's own
 * renderer, since OpenUI's Markdown has no tables.
 */
export const Markdown = defineComponent({
  name: "Markdown",
  props: { text: { type: String, required: true } },
  setup(props) {
    return () => <div class={clsx(markdownStyles.root, names.root)}>{drawBlocks(props.text)}</div>;
  },
});
