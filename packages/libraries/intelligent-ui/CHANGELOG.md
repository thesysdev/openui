# @openuidev/intelligent-ui-library

## 0.0.8

### Patch Changes

- [#2038](https://github.com/thesysdev/openui/pull/2038) [`85b3586`](https://github.com/thesysdev/openui/commit/85b3586533134d3af49b1e51229ff6391f03fcb4) Thanks [@i-subham23](https://github.com/i-subham23)! - A Form in the Intelligent UI library sends only its own fields.

  - `react-lang`: `triggerAction` takes an optional `formState` that shapes what each sending step carries.
  - `intelligent-ui-library`: needs the `@openuidev/react-lang` release with this option. A Form no longer sends another Form's values, sends the value an untouched field shows, and reads a value set by the same action as it is at the send.

- Updated dependencies [[`85b3586`](https://github.com/thesysdev/openui/commit/85b3586533134d3af49b1e51229ff6391f03fcb4)]:
  - @openuidev/react-lang@1.4.3
  - @openuidev/lang-core@1.4.3

## 0.0.7

### Patch Changes

- [#2037](https://github.com/thesysdev/openui/pull/2037) [`4a61074`](https://github.com/thesysdev/openui/commit/4a610745d8188fcd1716406c82315e308d598ced) Thanks [@i-subham23](https://github.com/i-subham23)! - Intelligent UI fixes from QA.

  - `Form("contact", [fields])` names a form. Input, RadioGroup and Select can start empty. With a null initial value, Checkbox starts unchecked, Slider at its minimum and Timer at zero. SegmentedControl takes an `onChange` action. HtmlView takes numeric `data`.
  - A double click, or Enter then Space, sends once. Enter in a text field presses the form's one primary sending Button. A send is held back when its action first empties a required field.
  - `@Payment` takes an optional fourth argument, `"percent"` or `"decimal"`. Without it the rate is a percent, as before.
  - Layout, contrast, right-to-left and narrow-screen fixes in Row, Grid, Box, Table, Markdown, Chart, Slider, Carousel, Timer, Svg, Popover and YouTube. `info` text is blue, and text on a coloured tile picks black or white by contrast.
  - KaTeX loads on first use. Until then a formula shows its source.

- [#2043](https://github.com/thesysdev/openui/pull/2043) [`0488500`](https://github.com/thesysdev/openui/commit/04885004d4a4e1feaffc5d7582f48793fb777f24) Thanks [@i-subham23](https://github.com/i-subham23)! - A List marker named like an icon shows that icon.

  - `react-components`: exports `isLucideIconName`.
  - `intelligent-ui-library`: a marker such as `"check"` or `"globe"` shows the icon; times and symbols stay as text.

- Updated dependencies [[`30eaeb6`](https://github.com/thesysdev/openui/commit/30eaeb604a2d91ea497cf1f4c7a7c80005f8e0ca), [`705ad35`](https://github.com/thesysdev/openui/commit/705ad35fe2b7f04b0f8dae1cae624bd064e433d8), [`ee260c5`](https://github.com/thesysdev/openui/commit/ee260c5bc1160e298399bc1df65598999bb7bb94), [`429edd6`](https://github.com/thesysdev/openui/commit/429edd6158abe9670ed6e4c4dd998d62da428ea3), [`0488500`](https://github.com/thesysdev/openui/commit/04885004d4a4e1feaffc5d7582f48793fb777f24), [`95a0dcf`](https://github.com/thesysdev/openui/commit/95a0dcf6c809c382ddb5fdecfa3445447e9ee973), [`4c1d477`](https://github.com/thesysdev/openui/commit/4c1d477677cb0f9a4d876f0dbe0e4906bc73a29a)]:
  - @openuidev/lang-core@1.4.0
  - @openuidev/react-components@0.0.9
  - @openuidev/react-lang@1.4.0

## 0.0.6

### Patch Changes

- [#1887](https://github.com/thesysdev/openui/pull/1887) [`16efaf5`](https://github.com/thesysdev/openui/commit/16efaf5d361caaec8511a44e03064f72c305a44a) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Fix rendering bugs found in visual and responsive audits: underscores inside words no longer turn into italics, text stays readable on ink, muted, faint, chart and named-color Box backgrounds, line and area charts fit every point instead of scrolling, RadioGroup options wrap long words, timeline markers line up when short, long and missing markers are mixed, Cards in a Row share a height and wrap when narrow, a Badge beside a title drops to the next line instead of breaking the title mid-word, Table cells wrap instead of hiding columns, bar charts fit the width, big numbers stay big inside Cards, a Card's closing button sits at the bottom, a Row with a Spacer wraps its far column when narrow, and a selectable Pressable keeps room for its check badge.

## 0.0.5

### Patch Changes

- [#1875](https://github.com/thesysdev/openui/pull/1875) [`e8b9eea`](https://github.com/thesysdev/openui/commit/e8b9eeaf283f9ab764ab6236543fd0c805e7893c) Thanks [@i-subham23](https://github.com/i-subham23)! - Flashcard: only the face turned toward the viewer shows. The front no longer shows mirrored behind the back in Firefox, the hint no longer stays mirrored in Safari, and the card stays visible through the whole flip.

## 0.0.4

### Patch Changes

- [#1766](https://github.com/thesysdev/openui/pull/1766) [`7a6869b`](https://github.com/thesysdev/openui/commit/7a6869b1f8b3eee4df3725a63078a4a2d7f9d658) Thanks [@synergiator](https://github.com/synergiator)! - Photo accepts `data:` URIs as image sources, so a source that react-ui's `Image` renders no longer silently shows the empty placeholder on the Photo path. `http(s)` stays required for everything else and non-media protocols (`javascript:`, `ftp:` …) stay rejected; `Link` keeps the stricter http(s)-only `webUrl()` — src is not href.

  A `src` that is absent or rejected reports `data-state="empty"` instead of `"loaded"`. Previously `loaded === current` was `null === null` when nothing was served, so a rejected image labelled itself as successfully displayed. The host-supplied `alt` remains the accessibility disclosure on both the `img` and the empty placeholder.

- Updated dependencies [[`8654024`](https://github.com/thesysdev/openui/commit/8654024195cfdf042aea71cb92a3b9ac6065707c)]:
  - @openuidev/react-components@0.0.6

## 0.0.3

### Patch Changes

- [#1689](https://github.com/thesysdev/openui/pull/1689) [`aa3f9fe`](https://github.com/thesysdev/openui/commit/aa3f9feeab0cfa5bbfd9aa50690abca01b20510d) Thanks [@mlubbad](https://github.com/mlubbad)! - Use CSS logical start alignment (`text-align: start`, `justify-content: flex-start`, and `border-inline-end`) for default unaligned text blocks, table headers/cells, option cards, citations, follow-up items, and tooltips so RTL (`dir="rtl"`) interfaces align naturally to the inline start while keeping LTR rendering unchanged.
- Updated dependencies [[`aa3f9fe`](https://github.com/thesysdev/openui/commit/aa3f9feeab0cfa5bbfd9aa50690abca01b20510d)]:
  - @openuidev/react-components@0.0.5

## 0.0.2

### Patch Changes

- [#1666](https://github.com/thesysdev/openui/pull/1666) [`136b535`](https://github.com/thesysdev/openui/commit/136b53510774fbd3a4bc15c727d0c4cd30654b28) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - A RadioGroup option with a description lines its radio up with the option's name. The description sits directly under the name in muted 14px text, without the browser's paragraph margins.
