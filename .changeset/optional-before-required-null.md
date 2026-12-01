---
"@openuidev/lang-core": patch
"@openuidev/react-ui": patch
---

Prompt signatures now print an optional argument that comes before a required one as `name: T | null` instead of `name?: T`. Arguments are positional, so the model can't leave such an argument out; it now writes `null` to skip it. The prompt's syntax rules say so too, and error hints show the same `|null` form (a prop with a default is no longer starred as required). This fixes `Text("hello")`, `OverviewCardItem(IconText(...))` and similar calls that failed to render. Prop order and parsing are unchanged, so saved programs keep working.

`createLibrary` now warns (outside production) when a component puts an optional prop before a required one. List components whose order can't change in the new `allowOptionalFirst` option (also accepted by `extend()`, where it joins the base list); react-ui's libraries list their existing ones.
