---
"@openuidev/react-ui": patch
"@openuidev/react-components": patch
---

Charts no longer draw missing values (`null`, a left-out key, `NaN`, empty or non-numeric strings) as 0. Line and area charts leave a gap; radar leaves a gap at the axis; scatter skips the point; funnel shows a faint "No data" stage; pie, radial and segmented bar legends and tooltips say "No data"; calendar heatmap shows an empty "No data" cell; mini line and area charts leave a gap and mini bar charts draw no bar (they used to crash on `null`). A real `0` still plots as 0. Pie, Radial, Radar, Scatter, Heatmap and Funnel show "No data available" instead of crashing when `data` is `null` or `undefined`, and mini charts render nothing.

Breaking for code that reads chart data types: `ChartData` values can now be `null` or `undefined`, `ExportChartData.values` is `(number | null)[]` (a missing value exports as `null`, not 0), and CalendarHeatmap's `onClick` gets `null` as the value for a day with no data.
