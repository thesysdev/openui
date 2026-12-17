---
"@openuidev/lang-core": minor
---

The system prompt now describes the library completely, so a server can read the library back from it.

- Signatures print `| null` for nullable props, so a required nullable prop such as `Stat(value: number | null)` is no longer shown as optional. `?` now means only "may be left out" (optional or has a default).
- Defaults print after the type: `type?: "single" | "multiple" = "multiple"`.
- Named types (`tagSchemaId`, such as `Format`) are defined once under `### Types`, after the component list.
- A union inside an array is in parentheses, also when it comes from `| null`: `(number | null)[]`.
- Group notes follow a blank line after the group's signatures.
