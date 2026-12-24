---
"@openuidev/server": minor
"openui-server": minor
---

A dashboard build no longer stops when its caller does. When the user closes the tab, `signal` fires or the framework stops reading, the build carries on and the dashboard is saved. If the build has no id yet, it stops, since nobody could open it.

- New `waitUntil` option on `create`, `edit` and `tools` (TypeScript), for hosts that freeze after the response, such as Next.js's `after`.
- In Python, an async build runs as its own task, and a streamed sync one finishes on a thread.
- Data tools can now run after the chat request has ended, so they can't depend on its resources, such as a database connection it closes.
