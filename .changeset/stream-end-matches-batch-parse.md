---
"@openuidev/lang-core": patch
---

At stream end the streaming parser now matches a batch parse of the same text: a statement that completed while streaming with a mismatched closer (`Text("hi"]`, `{k: 1)`) still marks the result `incomplete`, and a truncated redefinition left pending when the stream ends replaces the earlier completed statement.
