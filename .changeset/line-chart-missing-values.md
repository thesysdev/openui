---
"@openuidev/react-ui": patch
---

Line and area charts leave a gap for missing values (`null`, a left-out key, `NaN`, or an empty or non-numeric string) instead of drawing them as 0. No dot or hover dot is drawn there, and the tooltip says "No data". A point with gaps on both sides gets a dot so it stays visible, and a literal `0` still plots at 0. In stacked areas only the missing series breaks; the series above it keep stacking. Chat charts built from Query results keep a database `NULL` as missing too. `ChartData` values now accept `null`.
