---
"@openuidev/lang-core": patch
"@openuidev/intelligent-ui-library": patch
---

Required fields reject text that is only spaces.

- `lang-core`: `required` rejects strings that are empty after trimming. Other rules and the submitted value keep the original text. The Swift and Kotlin runtimes and the spec follow the same rule.
- `intelligent-ui-library`: needs `@openuidev/lang-core` 1.3.2 or later for this check.
