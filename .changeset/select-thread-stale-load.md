---
"@openuidev/react-headless": patch
---

A thread's messages load no longer lands in another thread. When `selectThread` or `switchToNewThread` runs before the previous thread's `getMessages` settles, that result (or its error) is ignored instead of replacing the messages shown, and `switchToNewThread` clears `isLoadingMessages`.
