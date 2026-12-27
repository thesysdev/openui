---
"@openuidev/cli": patch
---

Allow `openui generate-api-key` to launch a local browser from non-interactive shells outside CI. When the five-minute sign-in window expires, the CLI offers a fresh link in interactive terminals and shows how to try again in scripts.
