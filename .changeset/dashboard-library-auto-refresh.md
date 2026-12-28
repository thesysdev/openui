---
"@openuidev/dashboard-library": patch
---

The dashboard library's `promptOptions` now ask for a refresh interval only when a query's result can change while the dashboard is open. The default is 30 seconds for live activity and 60 seconds for other changing data. Queries for completed reporting periods or static filter options skip auto-refresh.
