---
"@openuidev/intelligent-ui-library": patch
---

Intelligent UI fixes from QA.

- `@openuidev/react-lang` is now a peer dependency, 1.3.1 or later, so the app and the library share one copy. Install it beside the library.
- `Form("contact", [fields])` names a form. Input, RadioGroup and Select can start empty. With a null initial value, Checkbox starts unchecked, Slider at its minimum and Timer at zero. SegmentedControl takes an `onChange` action. HtmlView takes numeric `data`.
- A double click, or Enter then Space, sends once. Enter in a text field presses the form's one primary sending Button. A send is held back when its action first empties a required field.
- `@Payment` takes an optional fourth argument, `"percent"` or `"decimal"`. Without it the rate is a percent, as before.
- Layout, contrast, right-to-left and narrow-screen fixes in Row, Grid, Box, Table, Markdown, Chart, Slider, Carousel, Timer, Svg, Popover and YouTube. `info` text is blue, and text on a coloured tile picks black or white by contrast.
- KaTeX loads on first use. Until then a formula shows its source.
