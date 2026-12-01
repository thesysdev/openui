---
"@openuidev/lang-core": patch
"@openuidev/react-ui": patch
---

Prompt signatures now print an optional argument that comes before a required one as `name: T | null` instead of `name?: T`. Arguments are positional, so such an argument can't be left out, and the prompt now tells the model to write `null` for it instead. The prompt's syntax rules say so too, and error hints show the same `|null` form (a prop with a default is no longer starred as required). Before, the prompt marked these arguments optional, so models wrote calls like `Text("hello")` or `OverviewCardItem(IconText(...))`, which fail to parse. Prop order and parsing are unchanged, so saved programs keep working.

`createLibrary` now warns (outside production) when a component puts an optional prop before a required one. List components whose order can't change in the new `allowOptionalFirst` option (also accepted by `extend()`, where it joins the base list); react-ui's libraries list their existing ones.
