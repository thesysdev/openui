---
"@openuidev/dashboard-library": patch
"@openuidev/react-lang": patch
"@openuidev/react-ui": patch
---

An open dashboard has a Refresh button in its bar. It runs the dashboard's queries again without a model call, and keeps the filters and the data on screen while they run. Its icon spins meanwhile, with "Loading data…" beside it, in place of the bar's separate loader. New `RefreshButton` slot, and `refresh()` on `useArtifactRenderer()` for your own header. In react-lang, `useRendererQuery()` has a `refresh()` that runs every query again, which react-ui now needs (react-lang >=1.3.2).

The dashboard library's `promptOptions` now require a refresh interval on every query.
