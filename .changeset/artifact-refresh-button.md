---
"@openuidev/dashboard-library": patch
"@openuidev/lang-core": patch
"@openuidev/react-lang": patch
"@openuidev/react-ui": patch
---

An open dashboard has a Refresh button in its bar. It runs the dashboard's queries again without a model call, and keeps the filters and the data on screen while they run. Its icon spins meanwhile, with "Loading data…" beside it, in place of the bar's separate loader. New `RefreshButton` slot, and `refresh()` on `useArtifactRenderer()` for your own header. In react-lang, `useRendererQuery()` has a `refresh()` that runs every query again, undefined without one, which react-ui now needs (react-lang >=1.3.2).

Fixes for queries that run again:

- A query that reads another's result waits for it, instead of running twice.
- The error in the bar follows each query: it stays while any query is failing, and is gone once the filter or the dashboard it belongs to is.
- A dashboard opened again on the same page starts from its latest results, not the ones it first loaded.
- `retry()` does nothing when no query failed.

The dashboard library's `promptOptions` now require a refresh interval on every query.
