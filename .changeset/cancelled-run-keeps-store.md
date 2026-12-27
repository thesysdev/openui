---
"@openuidev/react-headless": patch
---

A cancelled `processMessage` run no longer changes the store after the cancel. If the run is stopped (or another thread is selected) while its new thread is still being created, it no longer selects that thread and sends the request, and when it settles it no longer resets `isRunning` and the abort controller of a run started after the cancel, which left that run unstoppable.
