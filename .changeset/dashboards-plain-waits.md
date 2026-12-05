---
"@openuidev/server": patch
---

Dashboards: a plain `create` or `edit` (and the dashboard tools without `stream`) now waits until the dashboard is saved or failed, and resolves with the message saying which, instead of returning once generation starts. A failed build is no longer missed.
