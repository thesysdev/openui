---
"@openuidev/react-lang": patch
"@openuidev/intelligent-ui-library": patch
---

A Form sends the choices made outside it again, and nothing of a form it replaced.

- `react-lang`: the `formState` option of `triggerAction` also receives the page's values and the parsed program.
- `intelligent-ui-library`: a Form's send carries the page's own fields and `$variables`, leaves out those of other Forms, omits hidden reactive inputs and removed defaults, and retains earlier answers when a step replaces the full group of fields.
