---
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
"@openuidev/intelligent-ui-library": patch
---

Calculators in the Intelligent UI library update when their inputs change.

- `lang-core`, `react-lang`: a library can opt in to defaults that follow their inputs (`reactiveDefaults`) and to functions that read number strings (`acceptNumericStrings`). Both are off by default.
- `intelligent-ui-library`: needs `@openuidev/lang-core` and `@openuidev/react-lang` 1.3.2 or later. A `$variable` default that calls a function follows its inputs until edited, and functions read a picked number string such as "360" as a number.
