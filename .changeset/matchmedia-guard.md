---
"@openuidev/react-components": patch
"@openuidev/react-ui": patch
---

Guard `window.matchMedia` calls behind a feature check so charts, theme hooks, and reduced-motion checks do not throw in environments without `window.matchMedia` (such as jsdom).
