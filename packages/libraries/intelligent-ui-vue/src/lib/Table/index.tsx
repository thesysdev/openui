import { definitions } from "../../common/lib/definitions";
import { isElement } from "../../common/lib/schemas";
import { numberText } from "../../common/shared/text";
import { dataTable } from "../../components/DataTable";
import { inlineText } from "../../components/Markdown/inline";
import { bind } from "../bind";

// A URL or other long unbroken token may break anywhere; ordinary words keep breaking between words.
const LONG_TOKEN = /\S{24,}/;
// A link's URL is hidden, so only its label counts.
const visible = (text: string) => text.replace(/!?\[([^\]\n]*)\]\([^)\s]+\)/g, "$1");

export const Table = bind(definitions.Table, (p) => {
  // A cell may be a component, a number, or text with Markdown.
  const cell = (value: unknown) => {
    if (isElement(value)) return p.renderNode(value);
    if (typeof value === "number") return numberText(value) || value.toLocaleString("en-US");
    const text = String(value ?? "");
    return LONG_TOKEN.test(visible(text)) ? (
      <span style={{ overflowWrap: "anywhere" }}>{inlineText(text)}</span>
    ) : (
      inlineText(text)
    );
  };
  return () => {
    const { columns, rows } = p.props as { columns?: unknown; rows?: unknown };
    return dataTable({
      columns: Array.isArray(columns) ? columns.map((c) => String(c ?? "")) : [],
      rows: (Array.isArray(rows) ? rows : []).filter(Array.isArray) as unknown[][],
      cell,
    });
  };
});
