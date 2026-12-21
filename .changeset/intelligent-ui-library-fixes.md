---
"@openuidev/intelligent-ui-library": patch
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
"@openuidev/channels": patch
"@openuidev/react-components": patch
---

Intelligent UI fixes from QA.

**intelligent-ui-library**

- `@openuidev/lang-core` and `@openuidev/react-lang` are now peer dependencies, 1.3.2 or later. Install them beside the library.
- A field can bind to one item of a `$variable` (`$names[0]`, `$form.name`). `Form("contact", [fields])` names a form. Input, RadioGroup, DatePicker and Select can start empty. With a null initial value, Checkbox starts unchecked, Slider at its minimum and Timer at zero. SegmentedControl takes an `onChange` action. HtmlView takes numeric `data`. A `$variable` default that calls a function follows its inputs until edited.
- A Form sends only its own fields, and a send outside any Form no longer carries a Form's fields. A send is held back when its action first empties a required field.
- `@Payment` takes an optional fourth argument, `"percent"` or `"decimal"`. Without it the rate is a percent, as before. Functions read number strings as numbers.
- Layout, contrast, right-to-left and narrow-screen fixes in Row, Grid, Box, Table, Markdown, Chart, Slider, Carousel, Timer, Svg, Popover and YouTube. `info` text is blue, and text on a coloured tile picks black or white by contrast.
- KaTeX and the syntax highlighter load on first use. Until then a formula shows its source.

**lang-core, react-lang**

- Required fields reject whitespace-only strings. Other validation rules and submitted values retain the original text.
- Item bindings (`$x[i]`, `$x.field`) read and write that item. A library can opt in to defaults that follow their inputs (`reactiveDefaults`) and to functions that read number strings (`acceptNumericStrings`). `useParseResult` returns the current parse result. A `$variable` declared as an object with only a `value` key (`$item = {value: 5}`) keeps its object.
- A statement that starts inside an unclosed bracket ends the statement before it.
- `triggerAction` takes an optional `formState` that shapes what each sending step carries. Components receive `componentId`.

**react-components**

- Exports `isLucideIconName`. A pie's legend follows the chart's `format`. Fixes to the stacked legend, axis labels in Safari, Carousel paging, date pickers and CodeBlock, which loads Prism on first use.

**channels**

- A field bound to one item of a `$variable` no longer replaces the whole variable.
