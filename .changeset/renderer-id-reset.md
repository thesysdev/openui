---
"@openuidev/react-headless": patch
"@openuidev/react-ui": patch
---

A dashboard renderer that changes `id` without a new `key` no longer shows the previous dashboard's data error. Its data errors and in-flight count start clean, and a data call still running for the previous dashboard is ignored when it finishes.
