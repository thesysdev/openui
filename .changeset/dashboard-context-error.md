---
"@openuidev/server": patch
"openui-server": patch
---

Dashboard calls (`create`, `edit`, `get` and their tools) now throw `OpenUIApiError` with `invalid_input` for a missing user id or bad group ids, like their other bad arguments. `interpreter.execute` still throws `ToolExecutionError`.

`create` and `edit` now refuse an empty or blank `title` (create) or `prompt` with `invalid_input`, instead of building a dashboard with a blank or missing title.
