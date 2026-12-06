---
"@openuidev/lang-core": patch
---

`library.extend` with slots or overrides works on every zod in the peer range (`^3.25.0 || ^4.0.0`); it called `z.util.mergeDefs`, which zod only has from 4.0.8.
