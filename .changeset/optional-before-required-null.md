---
"@openuidev/lang-core": patch
---

Prompt signatures now print an optional argument that comes before a required one as `name: T | null` instead of `name?: T`. The model can't leave such an argument out (arguments are positional), so it now writes `null` to skip it. This fixes `Text("hello")`, `OverviewCardItem(IconText(...))` and similar calls that failed to render. Prop order and parsing are unchanged, so saved programs keep working.
