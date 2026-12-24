---
"@openuidev/dashboard-library": patch
---

The dashboard library's `promptOptions` no longer ask for a refresh interval on queries whose data does not change: ones that load only past dates, such as the previous period, or a fixed list, such as filter options. Every other query still refreshes, every 60 seconds, or every 30 when the user wants to watch something live.
