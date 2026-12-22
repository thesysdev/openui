# @openuidev/dashboard-library

## 1.2.1

### Patch Changes

- [#2047](https://github.com/thesysdev/openui/pull/2047) [`59b7292`](https://github.com/thesysdev/openui/commit/59b72928e801cef1ca2b93b74775a9843a4569b7) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - An open dashboard has a Refresh button in its bar. It runs the dashboard's queries again without a model call, and keeps the filters and the data on screen while they run. Its icon spins meanwhile, with "Loading data…" beside it, in place of the bar's separate loader. New `RefreshButton` slot, and `refresh()` on `useArtifactRenderer()` for your own header. In react-lang, `useRendererQuery()` has a `refresh()` that runs every query again, undefined without one, which react-ui now needs (react-lang >=1.3.2).

  Fixes for queries that run again:

  - A query that reads another's result waits for it, instead of running twice.
  - The error in the bar follows each query: it stays while any query is failing, and is gone once the filter or the dashboard it belongs to is.
  - A dashboard opened again on the same page starts from its latest results, not the ones it first loaded.
  - `retry()` does nothing when no query failed.

  The dashboard library's `promptOptions` now require a refresh interval on every query.

- [#2051](https://github.com/thesysdev/openui/pull/2051) [`58d1252`](https://github.com/thesysdev/openui/commit/58d125236979775f9d1971b6fe44c08feb669fcb) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboards get section headings that say what they show, and money in the right currency.

  - The prompt examples used the headings "Trends" and "Detail", which the title rule bans, and models copied them. The examples now name each section by its content, and the rule lists the generic headings models still wrote.
  - The prompt now asks for the currency code in every money format, US dollars by default: `{type: "currency-compact", currency: "USD"}`. A plain `"currency"` format still prints dollars, whatever the data is in, and models used it for other currencies.
  - Money whose currency code is read from data that has none prints without a symbol. Before, it printed dollars, or failed to render for `""` and other text that isn't a code. A format with no `currency` at all still prints US dollars.
  - In the written-in data example, the channel breakdown follows the period filter, so its total matches the headline.

- Updated dependencies [[`59b7292`](https://github.com/thesysdev/openui/commit/59b72928e801cef1ca2b93b74775a9843a4569b7)]:
  - @openuidev/react-lang@1.4.1

## 1.2.0

### Minor Changes

- [#1917](https://github.com/thesysdev/openui/pull/1917) [`1281fcd`](https://github.com/thesysdev/openui/commit/1281fcdc972bc9b3b8becc20cb0aad44373d07b9) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Fixes from dashboard QA:

  - `@DateRange($range)` turns a date filter's value (a preset such as "30d", or a custom "from..to" range) into start and end dates, plus the period before, so queries get real dates. It reads "<n>d", "<n>w", "<n>m", "<n>y", "today", "yesterday", "mtd", "qtd", "ytd" and "all"; a DateRangeFilter leaves out any option it can't read, and shows "Pick dates" for a starting value it can't read. Month and year presets count whole months from a month's last day ("1m" on March 31 starts March 1), and a custom range with a day that isn't on the calendar is not a range. The live example and rules use it instead of working out days in SQL.
  - `SearchFilter` is back. A Table's `search` takes its `$variable`; text written there is ignored.
  - SelectFilter and MultiSelectFilter options can hold a loaded list beside fixed options (`[{value: "all", …}, loaded]`), read as one list.
  - A Table date column of timestamps shows the time of day.
  - A CompareToggle hides when nothing on the dashboard has previous values to compare. One bound to a `$variable` always shows, since the program reads its choice and has no previous values while it is off.
  - On phones, a card whose content sizes itself (Table, KeyValues, Donut) no longer keeps the row's height.
  - Prompt notes on change in points for rates, "All" options, multi-select values and filter options from failed tools.
  - Compact KPI labels wrap to two lines instead of cutting off.
  - Y axes measure their ticks, stack totals and reference values, so long numbers aren't cut on the left.
  - Bars leave room for value labels on negative bars, so they don't cover the category names.
  - A reference-line chip that would sit on top of bars is left out; the legend still lists the line.
  - Screen-reader tables can't widen a phone dashboard.
  - Donut treats a percent format as shares only when the parts add up to 100; other values print as numbers.
  - On narrow cards a Dumbbell puts each name above its track, so the track keeps its width.
  - Filter dropdowns open above the trigger when there's no room below, and scroll inside the space they get.

## 1.1.1

### Patch Changes

- [#1722](https://github.com/thesysdev/openui/pull/1722) [`f9d365e`](https://github.com/thesysdev/openui/commit/f9d365e352086e816d4ea531e9ca2a50e6c351a8) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Prompt: order the page as answer, then explanation, then detail; keep headline numbers distinct; add the filters a request implies, opened on what it asks about, including over tools that take a query string; one value axis per chart; plain titles and labels; a period in progress stated once; a CompareToggle only where a chart has previous points. Column, Section and Reference descriptions state how they print deltas, descriptions and reference labels.

## 1.1.0

### Minor Changes

- [#1544](https://github.com/thesysdev/openui/pull/1544) [`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Show where a live artifact's numbers come from. `LiveArtifactRenderer` takes `enableProvenance`: the bar gets an inspect toggle (`ProvenanceToggle`), a click on a component or a number while inspecting selects it instead of acting, and `Provenance` shows your panel for it. By default it shows a Sources panel docked beside the dashboard, opened by the bar's "Sources" button: every query, and for a click its query, result and formula; pass `describeSource` to `Provenance` to name your tools, or children to use your own panel. `useArtifactProvenance()` returns the selection and the program's sources: each component's queries with their calls and results, the formula in between and its filters. Style inspect mode with `[data-openui-hover]`, `[data-openui-selected]` and `.openui-artifact-inspecting`.

  In lang-core, a component written inside a statement gets an id, `componentId` (`lead.2`: the third component inside `lead`), and `dataSources` lists it. In react-lang, components may receive `bindSource`, which marks their root element (`bindSource()`) and a prop's element (`bindSource("value")`); `readSourceTarget(element)` finds the component and prop under a click, also for components that don't call `bindSource`. `useDataSources()` returns `DataSources`. `Renderer.DefaultContent` is what `Renderer` shows without children. In the dashboard library, `Kpi`, `Stat` and `Kpis` mark their value and comparison. `@openuidev/react-ui` now needs `@openuidev/react-lang` 1.2.0 or later, for these APIs: update both together (`pnpm add @openuidev/react-ui@^0.19 @openuidev/react-lang@^1.2`). `@openuidev/assistant-ui` accepts `@openuidev/react-ui` and `@openuidev/react-headless` 0.19.

### Patch Changes

- Updated dependencies [[`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66), [`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66)]:
  - @openuidev/react-lang@1.2.0

## 1.0.2

### Patch Changes

- [#1689](https://github.com/thesysdev/openui/pull/1689) [`aa3f9fe`](https://github.com/thesysdev/openui/commit/aa3f9feeab0cfa5bbfd9aa50690abca01b20510d) Thanks [@mlubbad](https://github.com/mlubbad)! - Use CSS logical start alignment (`text-align: start`, `justify-content: flex-start`, and `border-inline-end`) for default unaligned text blocks, table headers/cells, option cards, citations, follow-up items, and tooltips so RTL (`dir="rtl"`) interfaces align naturally to the inline start while keeping LTR rendering unchanged.
- Updated dependencies [[`aa3f9fe`](https://github.com/thesysdev/openui/commit/aa3f9feeab0cfa5bbfd9aa50690abca01b20510d)]:
  - @openuidev/react-components@0.0.5

## 1.0.1

### Patch Changes

- [#1632](https://github.com/thesysdev/openui/pull/1632) [`0c067d8`](https://github.com/thesysdev/openui/commit/0c067d8113a9bb5a008342f087c12fc005e9972e) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Fixes from live tests of 1.0.0. Table, KeyValues and Donut cards fit their content instead of a fixed row height, and a row mixing a Table with a chart sizes from the table's rows. Paged tables keep their column widths and height, and a narrow table's scroll arrows sit beside the pager. The seventh series colour is now sienna, so it no longer looks like the first. Cohort and Heatmap headers no longer overlap in narrow cards. Axes show dates as "May 14" or "Nov 2025", and en-US `toLocaleString` date strings format as dates. A derived KPI shows a loading bar instead of `$0.00` during its first fetch. Bar axes use round steps, tooltips with no previous value say "Value", target chips move away from the data, and a `%` suffix format shows changes in points.

## 1.0.0

### Major Changes

- [#1620](https://github.com/thesysdev/openui/pull/1620) [`12dcdb6`](https://github.com/thesysdev/openui/commit/12dcdb66b06deb6129b66eb019c644eed349773c) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - The new and improved dashboard library. 45 components in 10 groups replace the 0.0.x components: Dashboard, Section, Row and Card for layout; KPIs and stats; time series and small multiples; bar comparisons and ranked lists; donuts, segmented bars and treemaps; scatter plots, heatmaps, cohorts and flows; US and world maps; tables with totals; and a FilterBar with select, multi-select, chip, date range and search filters. Values are raw numbers with a Format, cards can show previous values and a Compare mode, and `goodWhen` sets which direction is good. `ThemeProvider` takes `mode`, `lightTheme` and `darkTheme`, and themes server-rendered HTML before it hydrates. `promptOptions` carries generation rules and examples and loads no component code, so a server can import it. The export names are unchanged, but programs written for 0.0.x no longer render.

### Patch Changes

- Updated dependencies [[`c782147`](https://github.com/thesysdev/openui/commit/c78214746c306491745e4f008593f3bc34c51671)]:
  - @openuidev/react-lang@1.1.1

## 0.0.2

### Patch Changes

- [#1581](https://github.com/thesysdev/openui/pull/1581) [`2bc06b5`](https://github.com/thesysdev/openui/commit/2bc06b5bfc79fe99c22ebef094bac65c7c599280) Thanks [@i-subham23](https://github.com/i-subham23)! - `DashboardCardHeader` titles and `EntityList` values accept numbers and show them formatted. A number the model passed from a query (a star count, a fork count) made the component fail to render and the value disappear; a `0` showed as blank. Numbers now read like "4.1B", and timestamps like "Apr 1, 2026" ([#1552](https://github.com/thesysdev/openui/issues/1552)).
