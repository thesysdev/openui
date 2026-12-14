---
"@openuidev/react-ui": patch
---

Validate each number of a `Slider` value against its rules. `numeric` no longer rejects a slider that has a value, and `min`/`max` now check both ends of a range slider instead of only the first.
