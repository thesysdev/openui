---
"@openuidev/react-components": patch
"@openuidev/react-ui": patch
---

Allow charts to render in environments without `window.matchMedia`, `ResizeObserver` or a 2D canvas, such as jsdom tests, with no stubs. System theme detection falls back to light mode when `matchMedia` is unavailable. The agent interface's welcome mascot, welcome dither and send animation, and the cloud artifact's status pill, no longer throw there either.
