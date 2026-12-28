---
"@openuidev/lang-core": minor
"@openuidev/react-lang": minor
"@openuidev/devtools": minor
"@openuidev/vue-lang": minor
"@openuidev/svelte-lang": minor
"@openuidev/angular-lang": minor
"@openuidev/observability-cloud": patch
---

DevTools now work out of the box in Vue, Svelte and Angular apps, as they do with react-lang.

- `@openuidev/lang-core`: the renderer runtime publishes `openui:stream` events (streaming, settled, unmounted) on `@openuidev/observability`; `publishObservability: () => false` turns them off. `@openuidev/lang-core/runtime` exports `publishLibrary` / `publishedLibrary` for devtools' library registry.
- `@openuidev/devtools`: new `@openuidev/devtools/standalone` entry (`mountOpenUIDevtoolsStandalone`) loads a CDN build that brings its own React, for apps without it. Inspect accepts `openui:stream` / `openui:library` events; Debug is hidden when react-lang isn't there. `react` and `react-dom` peers are now optional.
- `@openuidev/vue-lang`, `@openuidev/svelte-lang`, `@openuidev/angular-lang`: in development, libraries are registered with devtools and the Inspect drawer mounts on its own.
- `@openuidev/react-lang`: uses lang-core's stream publisher; events keep their `react-lang:*` names.
- `@openuidev/observability-cloud`: also ships settled `openui:stream` events.
