---
"@openuidev/lang-core": patch
"@openuidev/vue-lang": patch
"@openuidev/svelte-lang": patch
"@openuidev/angular-lang": patch
---

`refresh()` in Vue, Svelte and Angular, as in react-lang: it runs every query again, keeping the filters and the data on screen, and does nothing while one is still loading. Read it next to `retry` from `useRendererQuery()`, `getRendererQuery()` or `injectRendererQuery()`. It is undefined when the program has no Query, so a refresh button can hide itself.
