---
"@openuidev/lang-core": minor
"@openuidev/react-lang": patch
---

New entry `@openuidev/lang-core/runtime`: the per-message runtime (parsing, Cloud bundles, state, queries, mutations, actions and error collection for one rendered message) that framework renderers are built on, with `rendersSame`, `createFieldValidator` and `parseResponseBundle`. react-lang now runs on it; its behaviour and public API are unchanged.
