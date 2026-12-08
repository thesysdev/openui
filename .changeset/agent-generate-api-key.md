---
"@openuidev/cli": patch
---

`generate-api-key` now runs when a coding agent starts it. The agent has no TTY, but it runs beside the developer, so the browser sign-in opens for them as usual. Other non-interactive runs, like CI, still stop with a message to run it in a terminal.
