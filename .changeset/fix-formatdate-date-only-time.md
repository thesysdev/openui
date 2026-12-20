---
"@openuidev/intelligent-ui-library": patch
---

Reject date-only `"YYYY-MM-DD"` values in `FormatDate` when `style` is `"time"` or `"datetime"`, matching its documented contract instead of inventing midnight.
