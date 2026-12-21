---
"@openuidev/react-components": patch
---

Carousel and CodeBlock fixes for the Intelligent UI library.

- The Carousel arrows work in right-to-left pages, and Next moves one slide on narrow screens.
- CodeBlock loads the Prism highlighter on first use, so an app that never shows code does not ship it.
