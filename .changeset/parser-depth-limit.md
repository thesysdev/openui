---
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
---

The parser drops a statement nested deeper than 256 levels (arrays, unary operators, or long operator chains) and reports a `depth-limit` error, instead of throwing `RangeError` and losing the whole program.
