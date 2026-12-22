# @openuidev/react-components

## 0.0.9

### Patch Changes

- [#2046](https://github.com/thesysdev/openui/pull/2046) [`705ad35`](https://github.com/thesysdev/openui/commit/705ad35fe2b7f04b0f8dae1cae624bd064e433d8) Thanks [@i-subham23](https://github.com/i-subham23)! - Carousel and CodeBlock fixes for the Intelligent UI library.

  - The Carousel arrows work in right-to-left pages, and Next moves one slide on narrow screens.
  - CodeBlock loads the Prism highlighter on first use, so an app that never shows code does not ship it.

- [#2045](https://github.com/thesysdev/openui/pull/2045) [`ee260c5`](https://github.com/thesysdev/openui/commit/ee260c5bc1160e298399bc1df65598999bb7bb94) Thanks [@i-subham23](https://github.com/i-subham23)! - X-axis labels stay below the plot in Safari. A legend row has the same space after its value as before its swatch.

- [#2044](https://github.com/thesysdev/openui/pull/2044) [`429edd6`](https://github.com/thesysdev/openui/commit/429edd6158abe9670ed6e4c4dd998d62da428ea3) Thanks [@i-subham23](https://github.com/i-subham23)! - The DatePicker opens on the chosen date, opens and closes from the keyboard, keeps a scrolled page in place, lets Escape close only an open month or year menu, stays open and unclipped inside a Popover, and can start empty.

- [#2043](https://github.com/thesysdev/openui/pull/2043) [`0488500`](https://github.com/thesysdev/openui/commit/04885004d4a4e1feaffc5d7582f48793fb777f24) Thanks [@i-subham23](https://github.com/i-subham23)! - A List marker named like an icon shows that icon.

  - `react-components`: exports `isLucideIconName`.
  - `intelligent-ui-library`: a marker such as `"check"` or `"globe"` shows the icon; times and symbols stay as text.

## 0.0.8

### Patch Changes

- [#1956](https://github.com/thesysdev/openui/pull/1956) [`2c9ebbf`](https://github.com/thesysdev/openui/commit/2c9ebbfae9ce24dba0eb2dfcc1322cd1fc039e20) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Let vertical grouped BarCharts display per-series stacks beside standalone bars. Fully stacked and horizontal charts are unchanged.

## 0.0.7

### Patch Changes

- [#1938](https://github.com/thesysdev/openui/pull/1938) [`143a406`](https://github.com/thesysdev/openui/commit/143a406330344833004fd14a5a574d0c7574ad5d) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Allow charts to render in environments without `window.matchMedia`, `ResizeObserver` or a 2D canvas, such as jsdom tests, with no stubs. System theme detection falls back to light mode when `matchMedia` is unavailable. The agent interface's welcome mascot, welcome dither and send animation, and the cloud artifact's status pill, no longer throw there either.

- [#1948](https://github.com/thesysdev/openui/pull/1948) [`d86e74b`](https://github.com/thesysdev/openui/commit/d86e74b85c07b0fcf07363502954471493cf2c71) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Use tick spacing to format small decimal chart axis labels without repeating them, while preserving compact labels for large values.

## 0.0.6

### Patch Changes

- [#1772](https://github.com/thesysdev/openui/pull/1772) [`8654024`](https://github.com/thesysdev/openui/commit/8654024195cfdf042aea71cb92a3b9ac6065707c) Thanks [@i-subham23](https://github.com/i-subham23)! - Charts no longer draw missing values (`null`, a left-out key, `NaN`, empty or non-numeric strings) as 0. Line and area charts leave a gap; radar leaves a gap at the axis; scatter skips the point; funnel shows a faint "No data" stage; pie, radial and segmented bar legends and tooltips say "No data"; calendar heatmap shows an empty "No data" cell; mini line and area charts leave a gap and mini bar charts draw no bar (they used to crash on `null`). A real `0` still plots as 0. Pie, Radial, Radar, Scatter, Heatmap and Funnel show "No data available" instead of crashing when `data` is `null` or `undefined`, and mini charts render nothing.

  Breaking for code that reads chart data types: `ChartData` values can now be `null` or `undefined`, `ExportChartData.values` is `(number | null)[]` (a missing value exports as `null`, not 0), and CalendarHeatmap's `onClick` gets `null` as the value for a day with no data.

## 0.0.5

### Patch Changes

- [#1689](https://github.com/thesysdev/openui/pull/1689) [`aa3f9fe`](https://github.com/thesysdev/openui/commit/aa3f9feeab0cfa5bbfd9aa50690abca01b20510d) Thanks [@mlubbad](https://github.com/mlubbad)! - Use CSS logical start alignment (`text-align: start`, `justify-content: flex-start`, and `border-inline-end`) for default unaligned text blocks, table headers/cells, option cards, citations, follow-up items, and tooltips so RTL (`dir="rtl"`) interfaces align naturally to the inline start while keeping LTR rendering unchanged.

## 0.0.4

### Patch Changes

- [#1700](https://github.com/thesysdev/openui/pull/1700) [`75684e7`](https://github.com/thesysdev/openui/commit/75684e773976525e442ed885c416ad8da0e2a756) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - react-ui and react-components now share one theme provider. react-ui re-exports `ThemeProvider`, `useTheme`, the default themes, swatches and theme hooks from react-components, so a single `ThemeProvider` from either package themes the components of both, including charts, markdown and popups that read the theme in JavaScript. react-ui's exports are unchanged. react-components adds a `@openuidev/react-components/theme` entry with only the theme code, and exports `ThemeContext`.

## 0.0.3

### Patch Changes

- [#1651](https://github.com/thesysdev/openui/pull/1651) [`f742499`](https://github.com/thesysdev/openui/commit/f742499390d7b28250f4b4c1780ef925b4b795db) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Bar, line and area charts that scroll sideways keep their full width when the app's CSS has an `svg { max-width: 100% }` reset. Before, the reset squeezed the chart to its box, cutting off the last categories with nothing left to scroll.

## 0.0.2

### Patch Changes

- [#1545](https://github.com/thesysdev/openui/pull/1545) [`716ce4f`](https://github.com/thesysdev/openui/commit/716ce4f2656b3ba6a27f5b97d8545ffa5f3b49c8) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Rewrite the README for the package's users: install, usage, theming, styling and overriding styles.
