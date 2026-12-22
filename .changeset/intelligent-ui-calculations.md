---
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
"@openuidev/intelligent-ui-library": patch
---

Calculators in the Intelligent UI library work with a picked number.

- `lang-core`, `react-lang`: a function can opt in to reading a number string such as "360" as a number (`acceptNumericStrings`). It is off by default.
- `intelligent-ui-library`: needs the `@openuidev/react-lang` release with this option. Every function reads a number picked in a Select, RadioGroup or SegmentedControl.
