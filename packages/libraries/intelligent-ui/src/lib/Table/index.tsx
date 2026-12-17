"use client";

import { defineComponent } from "@openuidev/react-lang";
import { DataTable } from "../../components/DataTable";
import { inline } from "../../components/Markdown/markdownBlocks";
import { isElement } from "../schemas";
import { TableSchema } from "./schema";

export * from "./schema";

// A URL or other long unbroken token may break anywhere; ordinary words keep breaking between words.
const LONG_TOKEN = /\S{24,}/;
// A link's URL is hidden, so only its label counts.
const visible = (text: string) => text.replace(/!?\[([^\]\n]*)\]\([^)\s]+\)/g, "$1");
export const Table = defineComponent({
  name: "Table",
  props: TableSchema,
  description:
    'Each row lists its cells in column order; a cell may be a component. Number columns align right: put the unit in the column header and plain numbers in the cells, e.g. "Time (min)" with 35, not "35 min".',
  component: ({ props, renderNode }) => {
    const columns = Array.isArray(props.columns) ? props.columns.map((c) => String(c ?? "")) : [];
    const rows = (Array.isArray(props.rows) ? props.rows : []).filter(Array.isArray) as unknown[][];

    // A cell may be a component, a number, or markdown-bearing text.
    const cell = (value: unknown) =>
      isElement(value) ? (
        renderNode(value)
      ) : typeof value === "number" ? (
        value.toLocaleString("en-US", { maximumFractionDigits: 2 })
      ) : LONG_TOKEN.test(visible(String(value ?? ""))) ? (
        <span style={{ overflowWrap: "anywhere" }}>{inline(String(value))}</span>
      ) : (
        inline(String(value ?? ""))
      );

    return <DataTable columns={columns} rows={rows} cell={cell} />;
  },
});
