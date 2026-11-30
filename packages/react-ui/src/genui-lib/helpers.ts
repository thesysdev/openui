import { toChartNumber } from "../components/Charts/utils/chartValue";

type ElementLike = {
  type: "element";
  props: Record<string, unknown>;
};

export function hasAllProps(obj: Record<string, unknown>, ...keys: string[]): boolean {
  return keys.every((k) => obj[k] != null);
}

export function asArray(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v == null) return [];
  return [v];
}

function asElementNodes(v: unknown): ElementLike[] {
  return asArray(v).filter(
    (x): x is ElementLike =>
      typeof x === "object" && x !== null && (x as Record<string, unknown>)["type"] === "element",
  );
}

export function buildChartData(
  labels: unknown,
  series: unknown,
): Record<string, string | number | null>[] {
  const lbls = asArray(labels) as string[];

  // Tabular format: labels = column names, series = 2D rows from Query results
  // e.g. AreaChart(data.columns, data.results) where columns=["day","views","users"]
  // and results=[["Mon",100,50],["Tue",200,75]]
  const rows = asArray(series);
  if (rows.length > 0 && Array.isArray(rows[0])) {
    // Column 0 = category labels, columns 1+ = series values
    const seriesNames = lbls.slice(1);
    return rows.map((row) => {
      const cells = row as unknown[];
      const point: Record<string, string | number | null> = { category: String(cells[0] ?? "") };
      seriesNames.forEach((name, si) => {
        // A SQL NULL (or an empty / non-numeric cell) stays null, so line and
        // area charts leave a gap there instead of drawing a 0.
        point[name] = toChartNumber(cells[si + 1]);
      });
      return point;
    });
  }

  // Original format: labels = x-axis values, series = Series() elements
  const seriesNodes = asElementNodes(series);
  return lbls.map((label, i) => {
    const point: Record<string, string | number | null> = { category: label };
    seriesNodes.forEach((s) => {
      const cat = s.props["category"];
      const vals = s.props["values"];
      if (typeof cat === "string" && Array.isArray(vals) && i < vals.length) {
        point[cat] = vals[i]!;
      }
    });
    return point;
  });
}

export function buildSliceData(slices: unknown): Record<string, string | number>[] {
  return asElementNodes(slices).map((s) => ({
    category: s.props["category"] as string,
    value: s.props["value"] as number,
  }));
}
