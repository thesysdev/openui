---
"@openuidev/intelligent-ui-library": patch
---

Intelligent UI fixes from QA.

- `@openuidev/lang-core` and `@openuidev/react-lang` are now peer dependencies, 1.3.2 or later. Install them beside the library.
- A field can bind to one item of a `$variable` (`$names[0]`, `$form.name`). `Form("contact", [fields])` names a form. Input, RadioGroup, DatePicker and Select can start empty. With a null initial value, Checkbox starts unchecked, Slider at its minimum and Timer at zero. SegmentedControl takes an `onChange` action. HtmlView takes numeric `data`. A `$variable` default that calls a function follows its inputs until edited.
- A Form sends only its own fields, and a send outside any Form no longer carries a Form's fields. A send is held back when its action first empties a required field.
- `@Payment` takes an optional fourth argument, `"percent"` or `"decimal"`. Without it the rate is a percent, as before. Functions read number strings as numbers.
- Layout, contrast, right-to-left and narrow-screen fixes in Row, Grid, Box, Table, Markdown, Chart, Slider, Carousel, Timer, Svg, Popover and YouTube. `info` text is blue, and text on a coloured tile picks black or white by contrast.
- KaTeX and the syntax highlighter load on first use. Until then a formula shows its source.
