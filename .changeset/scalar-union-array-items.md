---
"@openuidev/lang-core": patch
---

Type-check values against a union of scalar types (`number | null`, `string | number`). A string or a component in `Series.values` is a `type-mismatch` naming its index again, as it was before the field became `(number | null)[]`.
