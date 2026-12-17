import {
  css,
  Table as RCTable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@openuidev/react-components";
import type { ReactNode } from "react";

// react-components keeps every cell on one line, so a narrow column pushes the rest out of view.
// Words wrap; numbers stay whole.
const wrapCells = css`
  /* Header labels are flex items. Keep numeric headings on the physical right
     even when the table's inline start is on the right. */
  & .openui-table-head:not(.openui-table-head--align-right) {
    text-align: start;
    --_openui-table-head-label-justify: flex-start;
  }
  & .openui-table-head--align-right {
    --_openui-table-head-label-justify: right;
  }
  & .openui-table-cell:not(.openui-table-cell--align-right) {
    text-align: start;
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

const NUMERIC =
  /^[-+−]?[$€£¥₹]?\s?\d[\d,]*(\.\d+)?\s?(%|[kmb]|bn|ms|s|sec|min|hr?|hrs|days?|kg|g|mg|lbs?|km|m|cm|mm|ft|mi|ml|l|°[cf]|[kmgt]?b|km\/h|mph)?$/i;
/** A shared table for Markdown and structured cells. */
export function DataTable({
  columns,
  rows,
  header,
  cell,
  className,
}: {
  columns: string[];
  rows: unknown[][];
  header?: (label: string) => ReactNode;
  cell: (value: unknown) => ReactNode;
  className?: string;
}) {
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
      cells.every((v) => typeof v === "number" || (typeof v === "string" && NUMERIC.test(v.trim())))
    );
  });

  // react-components' container is 100% wide with a 1px border and sets no box-sizing, so it is
  // 2px wider than its column on a page with no reset.
  return (
    <RCTable
      className={[wrapCells, className].filter(Boolean).join(" ")}
      containerStyle={{ boxSizing: "border-box" }}
    >
      <TableHeader>
        <TableRow>
          {columns.map((c, i) => (
            <TableHead key={i} align={numeric[i] ? "right" : undefined}>
              {header ? header(c) : c}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, r) => (
          <TableRow key={r}>
            {columns.map((_, c) => (
              <TableCell key={c} align={numeric[c] ? "right" : undefined}>
                {cell(row[c])}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </RCTable>
  );
}
