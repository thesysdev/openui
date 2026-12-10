---
"@openuidev/server": minor
"openui-server": minor
---

Dashboards: a plain `create` or `edit` (and the dashboard tools without `stream`) now waits until the dashboard is saved or failed, and returns the message saying which, instead of returning once generation starts. A failed build is no longer missed. The call often takes a minute or more, so give the route that makes it a long enough timeout. The tools' reply reminder now asks the model to name the dashboard only if it was built, so a failed build isn't reported as ready.
