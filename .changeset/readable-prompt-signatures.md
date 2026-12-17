---
"@openuidev/lang-core": minor
---

The system prompt now describes the library completely, so a server can read the library back from it.

- Signatures print `| null` for nullable props, so a required nullable prop such as `Stat(value: number | null)` is no longer shown as optional. `?` now means only "may be left out" (optional or has a default).
- Defaults print after the type when they fill a left-out prop: `type?: "single" | "multiple" = "multiple"`. A default that changes between calls (a function default such as a timestamp) is not printed, so the prompt stays the same on every call.
- Named types (`tagSchemaId`, such as `Format`) are defined once under `### Types`, after the component list.
- A union inside an array is always in parentheses, and only then: `("a" | "b")[]`, but `Card[]` where it was `(Card)[]`.
- Literal values print as JSON, prop names that are not identifiers are quoted, and a description stays on one line.
- Group notes follow a blank line after the group's signatures.
- `z.null()` prints `null` instead of `any`, and nullable function results print `| null`.
- Function and action signatures print named types inline, as their JSON schema already does.
- `library.prompt()` no longer depends on every prop having a JSON schema form: a `z.date()` prop still prints as `any`.
- The parser accepts `null` for a required prop whose schema allows it (`z.number().nullable()`), instead of reporting `null-required` and dropping the component. Leaving the prop out is still `missing-required`. A nullable prop with a default now keeps an explicit `null` instead of taking the default, as zod does. Function and action arguments follow the same rule when the call runs.
