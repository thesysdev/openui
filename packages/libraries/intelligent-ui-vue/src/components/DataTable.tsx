import { clsx } from "clsx";
import type { VNodeChild } from "vue";
import { numericColumns, wrapCells } from "../common/components/dataTable";
import { baseTable, baseTableCell, baseTableHead } from "../common/react-components";

const { tableStyles, names } = baseTable;
const { tableCellStyles, names: cellNames } = baseTableCell;
const { tableHeadStyles, names: headNames } = baseTableHead;

/** A table for Markdown and structured cells, with OpenUI's table look. */
export function dataTable({
  columns,
  rows,
  header,
  cell,
  className,
}: {
  columns: string[];
  rows: unknown[][];
  header?: (label: string) => VNodeChild;
  cell: (value: unknown) => VNodeChild;
  className?: string;
}) {
  const right = numericColumns(columns, rows);
  // The container sets no box-sizing: its border made it 2px wider than its column.
  return (
    <div class={clsx(tableStyles.container, names.container)} style={{ boxSizing: "border-box" }}>
      <table class={clsx(tableStyles.root, names.root, wrapCells, className)}>
        <thead class={names.header}>
          <tr class={clsx(tableStyles.row, names.row)}>
            {columns.map((label, i) => (
              <th
                key={i}
                class={clsx(
                  tableHeadStyles.root,
                  headNames.root,
                  right[i] && tableHeadStyles.align.right,
                  headNames.align[right[i] ? "right" : "left"],
                )}
              >
                <div class={clsx(tableHeadStyles.content, headNames.content)}>
                  <div class={clsx(tableHeadStyles.label, headNames.label)}>
                    {header ? header(label) : label}
                  </div>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody class={names.body}>
          {rows.map((row, r) => (
            <tr key={r} class={clsx(tableStyles.row, names.row)}>
              {columns.map((_, c) => {
                const align = right[c] ? "right" : "left";
                return (
                  <td
                    key={c}
                    class={clsx(
                      tableCellStyles.root,
                      cellNames.root,
                      tableCellStyles.align[align],
                      cellNames.align[align],
                    )}
                  >
                    {cell(row[c])}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
