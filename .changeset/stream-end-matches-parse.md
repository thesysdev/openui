---
"@openuidev/lang-core": patch
---

The streaming parser now matches a batch `parse()` at stream end in two more cases: a final redefinition that needed implicit closing replaces the earlier statement, and a closing bracket that does not match its opener no longer ends the statement, so `incomplete` stays `true` as in `parse()`.
