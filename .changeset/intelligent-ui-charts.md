---
"@openuidev/react-components": patch
"@openuidev/intelligent-ui-library": patch
---

Chart legends and axis labels read correctly.

- `react-components`: a pie's legend follows the chart's `format`, groups thousands, stays readable in a narrow chart, ends a long name in an ellipsis and keeps its width in a shrink-to-fit parent. X-axis labels stay below the plot in Safari.
- `intelligent-ui-library`: a pie legend shows shares, or values when the chart sets `format` to `"number"`.
