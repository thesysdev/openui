"use client";

import {
  css,
  Table as RCTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import { inline } from "../../components/Markdown/markdownBlocks";
import { isElement } from "../schemas";
import { TableSchema } from "./schema";

export * from "./schema";

// react-components keeps every cell on one line, so a narrow column pushes the rest out of view.
// Words wrap; numbers stay whole.
const wrapCells = css`
  & .openui-table-cell:not(.openui-table-cell--align-right) {
    white-space: normal;
    overflow-wrap: break-word;
  }
  & .openui-table-cell .openui-intelligent-link {
    overflow-wrap: inherit;
  }
  & .openui-table-cell--align-right {
    font-variant-numeric: tabular-nums;
  }
`;

const NUMERIC = /^[-+−]?[$€£¥₹]?\s?\d[\d,]*(\.\d+)?\s?(%|[kKmMbB]|bn)?$/;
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

    // A column of numbers (or amounts like "$1.2k" and "45%") aligns right.
    // Kept from the kit's own Table: react-components has the align prop but
    // not the detection, and the schema promises this behaviour.
    const numeric = columns.map((_, c) => {
      const cells = rows
        .map((r) => r[c])
        .filter(
          (v) =>
            v != null && v !== "" && !(typeof v === "string" && /^(n\/a|—|–|-)$/i.test(v.trim())),
        );
      return (
        cells.length > 0 &&
        cells.every(
          (v) => typeof v === "number" || (typeof v === "string" && NUMERIC.test(v.trim())),
        )
      );
    });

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

    // react-components' container is 100% wide with a 1px border and sets no box-sizing, so it is
    // 2px wider than its column on a page with no reset.
    return (
      <RCTable className={wrapCells} containerStyle={{ boxSizing: "border-box" }}>
        <TableHeader>
          <TableRow>
            {columns.map((c, i) => (
              <TableHead key={i} align={numeric[i] ? "right" : "left"}>
                {c}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, r) => (
            <TableRow key={r}>
              {columns.map((_, c) => (
                <TableCell key={c} align={numeric[c] ? "right" : "left"}>
                  {cell(row[c])}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </RCTable>
    );
  },
});
