---
"@openuidev/server": patch
"openui-server": patch
---

`OpenUIApiError.code` falls back to the error's `type` when `code` is missing or only holds the HTTP status, so more failures carry a named reason instead of `http_error`.
