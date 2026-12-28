import { webUrl } from "../../shared/url";

// A small Markdown parser. It returns data rather than HTML, so nothing in the text can become a
// tag, and a text's direction can be read from it before it is drawn.
// Inline: **bold**, *italic*, ~~strike~~, `code`, [text](https://...).
// Blocks: paragraphs, # headings, - and 1. lists, > quotes, ``` code, ---, | tables |.

/** A piece of a line. */
export type Inline =
  | string
  | { kind: "code"; text: string }
  | { kind: "math"; tex: string; key: string }
  | { kind: "strong" | "strike" | "em"; children: Inline[] }
  /** Without an http(s) URL, only its label shows. */
  | { kind: "link"; href: string | null; children: Inline[] };

// Underscores inside a word (max_tokens, OPENAI_API_KEY) are literal, as in CommonMark.
const INLINE =
  /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*|(?<![\p{L}\p{N}])__[^_\n]+?__(?![\p{L}\p{N}]))|(~~[^~\n]+?~~)|(\*[^*\s][^*\n]*?\*|(?<![\p{L}\p{N}])_[^_\s][^_\n]*?_(?![\p{L}\p{N}]))|(!\[[^\]\n]*\]\([^)\s]+\)|\[[^\]\n]+\]\([^)\s]+\))|((?<![\\$\p{L}\p{N}])\$(?![\s$])[^$\n]*?[^\s$\\,/;:]\$(?![\d$]))|(\$\$[^$\n]+\$\$|\\\([^\n]+?\\\)|\\\[[^\n]+?\\\])/u;

// A model can concatenate a formula into prose without delimiters. Recover only
// braced scripts with a recognizable math command, outside code and link targets.
const BARE_SCRIPT =
  /(?<![\p{L}\p{N}_\\])[a-zA-Z][_^]\{[a-zA-Z0-9 +\-]*\\(?:pi|theta|alpha|beta|gamma|omega|infty)\b[a-zA-Z0-9 +\-]*\}/gu;

function appendProse(out: Inline[], text: string, key: string) {
  let start = 0;
  for (const match of text.matchAll(BARE_SCRIPT)) {
    if (match.index > start) out.push(text.slice(start, match.index));
    out.push({ kind: "math", tex: match[0], key: `${key}-math-${match.index}` });
    start = match.index + match[0].length;
  }
  if (start < text.length) out.push(text.slice(start));
}

/** The pieces of a line. `key` starts the keys of its formulas, which stay the same as text is added. */
export function inline(text: string, key = "i"): Inline[] {
  const out: Inline[] = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      appendProse(out, rest, `${key}-${n}`);
      break;
    }
    if (m.index) appendProse(out, rest.slice(0, m.index), `${key}-${n}`);
    const token = m[0];
    const k = `${key}-${n++}`;
    if (m[1]) out.push({ kind: "code", text: token.slice(1, -1) });
    else if (m[2]) out.push({ kind: "strong", children: inline(token.slice(2, -2), k) });
    else if (m[3]) out.push({ kind: "strike", children: inline(token.slice(2, -2), k) });
    else if (m[4]) out.push({ kind: "em", children: inline(token.slice(1, -1), k) });
    else if (m[6] || m[7]) {
      const delimiter = m[7] ? 2 : 1;
      out.push({ kind: "math", tex: token.slice(delimiter, -delimiter), key: k });
    } else {
      // An image (![alt](url)) shows as a link to it, labelled with its alt text.
      const close = token.indexOf("](");
      const label = token.slice(token.startsWith("!") ? 2 : 1, close) || "Image";
      const href = webUrl(token.slice(close + 2, -1));
      out.push({ kind: "link", href, children: inline(label, k) });
    }
    rest = rest.slice(m.index + token.length);
  }
  return out;
}

/** The words in a line, without the formulas. */
export const plainText = (parts: Inline[]): string =>
  parts
    .map((part) =>
      typeof part === "string"
        ? part
        : part.kind === "code"
          ? part.text
          : part.kind === "math"
            ? ""
            : plainText(part.children),
    )
    .join("");

export type Block =
  | { kind: "p" | "quote"; text: string }
  | { kind: "h"; level: number; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: { text: string; sub?: string }[] }
  | { kind: "code"; text: string; lang: string }
  | { kind: "hr" }
  | { kind: "table"; head: string[]; rows: string[][] };

const LIST_ITEM = /^\s{0,3}([-*+]|(\d+)[.)])\s+(.*)$/;
const ANY_ITEM = /^(\s*)([-*+]|(\d+)[.)])\s+(.*)$/;
const indent = (line: string) => line.length - line.trimStart().length;
export const TASK = /^\[([ xX])\]\s+/;
const FENCE = /^\s*```/;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const tableStarts = (lines: string[], i: number) =>
  lines[i].includes("|") && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]);
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

export function blocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*```/.test(line)) {
      const lang = /^\s*```\s*([\w.+#-]*)/.exec(line)?.[1] ?? "";
      const body: string[] = [];
      for (i++; i < lines.length && !/^\s*```/.test(lines[i]); i++) body.push(lines[i]);
      out.push({ kind: "code", text: body.join("\n"), lang });
      i++;
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      out.push({ kind: "h", level: heading[1].length, text: heading[2] });
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push({ kind: "hr" });
      i++;
      continue;
    }
    if (tableStarts(lines, i)) {
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++)
        rows.push(cells(lines[i]));
      // A row wider than the header keeps its cells, under blank headings.
      const width = Math.max(head.length, ...rows.map((row) => row.length));
      while (head.length < width) head.push("");
      out.push({ kind: "table", head, rows });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const body: string[] = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++)
        body.push(lines[i].replace(/^\s*>\s?/, ""));
      out.push({ kind: "quote", text: body.join(" ") });
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      const ordered = !!item[2];
      const base = indent(line);
      // Lines indented past an item's marker belong to it: a nested list, or more of its text.
      const items: { text: string; inner: string[] }[] = [];
      for (; i < lines.length; i++) {
        if (!lines[i].trim() && items.length) {
          // Blank lines stay in the list when the next line is indented under the item or is its next item.
          let j = i + 1;
          while (j < lines.length && !lines[j].trim()) j++;
          const after = j < lines.length ? ANY_ITEM.exec(lines[j]) : null;
          const sibling = after && indent(lines[j]) <= base + 1 && !!after[3] === ordered;
          if (j < lines.length && !sibling && indent(lines[j]) >= base + 2)
            items[items.length - 1].inner.push(...lines.slice(i, j).map(() => ""));
          else if (!sibling) break;
          i = j - 1;
          continue;
        }
        const next = ANY_ITEM.exec(lines[i]);
        const depth = indent(lines[i]);
        if (next && depth <= base + 1) {
          if (!!next[3] !== ordered) break;
          items.push({ text: next[4], inner: [] });
        } else if (lines[i].trim() && depth >= base + 2 && items.length) {
          items[items.length - 1].inner.push(lines[i]);
        } else break;
      }
      out.push({
        kind: "list",
        ordered,
        start: ordered ? Number(item[2]) : 1,
        items: items.map(({ text, inner }) => {
          const rich = inner.some((l, n) => !l.trim() || FENCE.test(l) || tableStarts(inner, n));
          if (!rich && !inner.some((l) => ANY_ITEM.test(l)))
            return { text: [text, ...inner.map((l) => l.trim())].join(" ") };
          // With blocks inside, the lines straight under the item still continue its text.
          let lead = 0;
          while (
            rich &&
            lead < inner.length &&
            inner[lead].trim() &&
            !ANY_ITEM.test(inner[lead]) &&
            !FENCE.test(inner[lead]) &&
            !tableStarts(inner, lead) &&
            !/^\s*(>|#{1,6}\s)/.test(inner[lead])
          )
            lead++;
          const rest = inner.slice(lead);
          const cut = Math.min(...rest.filter((l) => l.trim()).map(indent));
          return {
            text: [text, ...inner.slice(0, lead).map((l) => l.trim())].join(" "),
            sub: rest.map((l) => l.slice(cut)).join("\n"),
          };
        }),
      });
      continue;
    }
    const body: string[] = [];
    for (
      ;
      i < lines.length &&
      lines[i].trim() &&
      !LIST_ITEM.test(lines[i]) &&
      !tableStarts(lines, i) &&
      !/^(#{1,6})\s|^\s*```|^\s*>/.test(lines[i]);
      i++
    )
      body.push(lines[i].trim());
    out.push({ kind: "p", text: body.join(" ") });
  }
  return out;
}

/** The gap above a block, from the block before it. A rule keeps its own 20px on both sides. */
export function gapBefore(
  prev: Block | undefined,
  block: Block,
): "afterHeading" | "beforeHeading" | "list" | "normal" | null {
  if (!prev || block.kind === "hr" || prev.kind === "hr") return null;
  if (prev.kind === "h") return "afterHeading";
  if (block.kind === "h") return "beforeHeading";
  if (prev.kind === "p" && block.kind === "list") return "list";
  return "normal";
}
