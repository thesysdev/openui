import {
  categoryOf,
  narrow,
  rowsOf,
  seriesColors,
  seriesIn,
  seriesOf,
  toNumber,
} from "../../common/lib/Chart/data";
import { definitions } from "../../common/lib/definitions";
import { CARTESIAN } from "../../components/Chart/CartesianChart";
import { PieChart } from "../../components/Chart/PieChart";
import { ScatterChart } from "../../components/Chart/ScatterChart";
import { useIntelligentTheme } from "../../components/ThemeProvider/ThemeProvider";
import { bind } from "../bind";

export const Chart = bind(definitions.Chart, (p) => {
  const theme = useIntelligentTheme();
  return () => {
    const { type, data, x, series: asked, format, stacked, height: px } = p.props;
    const rows = rowsOf(data);
    const category = categoryOf(rows, x);
    if (!rows.length || !category) return null;
    const series = seriesOf(rows, category, asked);
    const colors = (names: number, shown?: number) =>
      seriesColors(theme?.theme.value, names, shown);

    // One slice per row, valued by the first series. It has no height: a short pie would be drawn
    // over what comes below.
    if (type === "pie" || type === "donut") {
      const value = series[0] ?? "";
      const sorted = rows
        .map((row) => ({
          // The value column may be the one that names the slices.
          key: String(value === category ? toNumber(row[category]) : row[category]),
          value: toNumber(row[value]) ?? 0,
          missing: toNumber(row[value]) === null,
        }))
        .sort((a, b) => b.value - a.value);
      const palette = colors(rows.length);
      return (
        <PieChart
          slices={sorted.map((slice, i) => ({ ...slice, color: palette[i] }))}
          donut={type === "donut"}
          percent={format === "percent"}
        />
      );
    }

    const height = typeof px === "number" ? px : undefined;
    if (type === "scatter") {
      const points = series.map((name) => ({
        name,
        points: rows.flatMap((row) => {
          const [x, y] = [toNumber(row[category]), toNumber(row[name])];
          return x === null || y === null ? [] : [{ x, y }];
        }),
      }));
      return <ScatterChart series={points} height={height} colors={colors(series.length)} />;
    }

    const plotted = narrow(rows, category, series);
    const kind = type === "line" || type === "area" ? type : "bar";
    const CartesianChart = CARTESIAN[kind];
    return (
      <CartesianChart
        rows={plotted}
        category={category}
        stacked={kind === "area" ? stacked === true : kind === "bar" && !!stacked}
        height={height}
        colors={colors(series.length, seriesIn(plotted, category).length)}
      />
    );
  };
});
