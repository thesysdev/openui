---
"@openuidev/lang-core": patch
---

Double-quoted strings decode their JSON escapes (`\"`, `\\`, `\t`, `\n`, `\uXXXX` …) even when the string holds a raw newline or tab, which spec §1.3/§1.4 allow together. Previously any raw control character made the lexer's `JSON.parse` throw and its fallback keep *every* escape in the string as literal backslash text — the user saw `\"hi\"` instead of `hi`, with no error (#1445).

While streaming, a chunk that ends inside a `\u` escape no longer flickers raw escapes either: completed escapes decode immediately, and the incomplete `\u` stays as written until the next chunk completes it. An unknown escape keeps its backslash instead of corrupting the rest of the string, matching the single-quote branch's tolerance.
