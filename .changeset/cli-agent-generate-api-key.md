---
"@openuidev/cli": patch
---

`generate-api-key` runs when a coding agent is detected on your own machine: the browser sign-in opens for you, and the key is written to `.env` without being printed. In CI, over SSH, on Linux without a display, or with no terminal and no agent, it still stops with the "run this in a terminal" message. `openui create` accepts the same project name as an argument and with `--name`.
