---
"openui-server": patch
---

Serialize `NaN`, `Infinity`, and `-Infinity` floats in `json_text` as `null` to match JavaScript's `JSON.stringify` and `@openuidev/server`, so Python data tools returning non-finite floats (such as pandas `DataFrame.to_dict("records")` with missing values) succeed during dashboard builds and script runs.

author: @anascherif
author: @mr-codastic
