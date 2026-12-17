---
"@openuidev/lang-core": patch
---

A required prop or argument whose schema allows `null` (`z.number().nullable()`) now accepts `null`, as zod does, instead of reporting `null-required` and dropping the component. Leaving it out is still `missing-required`. A nullable prop with a default keeps an explicit `null` instead of taking the default. Function and action arguments follow the same rule when the call runs.
