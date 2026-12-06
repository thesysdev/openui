---
"@openuidev/react-ui": minor
---

Breaking: `OverviewCardItem` and `ImageText` now put their required props first. `OverviewCardItem(top, bottom?, id?)` (was `id?, top, bottom?`) and `ImageText(src, title, alt?, …)` (was `src, alt?, title, …`). Arguments are positional, so the optional `id` and `alt` couldn't be left out before the required prop, and models that left them out produced broken cards. Saved messages written in the old order render wrong after this change.
