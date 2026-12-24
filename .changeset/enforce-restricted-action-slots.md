---
"@openuidev/lang-core": patch
---

Report `step-not-allowed` when an action step is outside a restricted action slot (e.g. `@OpenUrl` in a slot typed `z.union([steps.ToAssistant.ref])`). A bare step is dropped from the prop; inside `Action([...])` only that step is dropped.
