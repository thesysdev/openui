---
"@openuidev/dashboard-library": patch
---

The dashboard library's `promptOptions` ask for a refresh interval where it is useful: on every query whose result can change while the dashboard is open, 30 seconds for live activity and 60 for the rest. A query for a period that has ended, or for a fixed list, no longer gets one.
