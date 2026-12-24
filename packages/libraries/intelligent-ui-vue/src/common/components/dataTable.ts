import { css } from "../react-components";

// Words wrap and numbers stay whole, so a narrow column keeps the rest in view.
export const wrapCells = css`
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

/** Whether each column holds only numbers, or amounts like "$1.2k" and "45%". Those align right. */
export const numericColumns = (columns: string[], rows: unknown[][]) =>
  columns.map((_, c) => {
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
