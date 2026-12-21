---
"@openuidev/react-components": patch
"@openuidev/intelligent-ui-library": patch
---

A List marker named like an icon shows that icon.

- `react-components`: exports `isLucideIconName`.
- `intelligent-ui-library`: needs the `@openuidev/react-components` release with this export. A marker such as `"check"` or `"globe"` shows the icon; times and symbols stay as text.
