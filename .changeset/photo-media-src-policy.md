---
"@openuidev/intelligent-ui-library": patch
---

Photo accepts `data:` URIs as image sources, so a source that react-ui's `Image` renders no longer silently shows the empty placeholder on the Photo path. `http(s)` stays required for everything else and non-media protocols (`javascript:`, `ftp:` …) stay rejected; `Link` keeps the stricter http(s)-only `webUrl()` — src is not href.

A `src` that is absent or rejected reports `data-state="empty"` instead of `"loaded"`. Previously `loaded === current` was `null === null` when nothing was served, so a rejected image labelled itself as successfully displayed. The host-supplied `alt` remains the accessibility disclosure on both the `img` and the empty placeholder.
