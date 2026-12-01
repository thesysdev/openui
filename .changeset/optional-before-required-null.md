---
"@openuidev/lang-core": patch
---

Prompt signatures now print an optional argument that comes before a required one as `name: T | null` instead of `name?: T`, and the prompt's syntax rules tell the model to write `null` for it. Arguments are positional, so such an argument can't be left out: before, models wrote calls like `Text("hello")` or `OverviewCardItem(IconText(...))`, which fail to parse. Prop order and parsing are unchanged, so saved programs keep working.
