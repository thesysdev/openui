---
"@openuidev/server": patch
"openui-server": patch
---

`dashboards.tools()` gives the agent new guidance, modeled on a production dashboards app: the create prompt describes what the user wants to see, who it's for and which data to use, and leaves the queries, date ranges and filters to the dashboard model, which explores the data itself. The descriptions also tell the agent to say when a build fails, never describe a change that didn't happen, and wait when a dashboard is still being built.
