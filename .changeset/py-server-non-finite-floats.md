---
"openui-server": patch
---

A data tool's NaN or Infinity is sent as `null`, as `@openuidev/server` sends it, instead of failing the call. A missing value in pandas rows no longer hides a tool's result from the model during a build or fails a dashboard script's call.
