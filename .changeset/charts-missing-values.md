---
"@openuidev/react-ui": patch
"@openuidev/react-components": patch
---

Charts no longer draw missing values (`null`, a left-out key, `NaN`, empty or non-numeric strings) as 0. Line and area charts leave a gap; radar leaves a gap at the axis; scatter skips the point; funnel shows a faint "No data" stage; pie, radial and segmented bar legends and tooltips say "No data"; calendar heatmap shows an empty "No data" cell. A real `0` still plots as 0. Pie, Radial, Radar, Scatter, Heatmap and Funnel show "No data available" instead of crashing when `data` is `null` or `undefined`.

Breaking for code that reads chart data types: `ChartData` values can now be `null` or `undefined`, and `ExportChartData.values` is `(number | null)[]` (a missing value exports as `null`, not 0).
