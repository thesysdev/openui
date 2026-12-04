---
"@openuidev/server": patch
---

Input errors the SDK raises itself (`invalid_input`) now carry `status: 400`, so `error.status ?? 500` answers 400 rather than 500.
