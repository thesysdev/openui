---
"@openuidev/lang-core": patch
---

`excess-args` now reports what it dropped and when it is only a warning. A call that passes more arguments than its signature drops the extras; when every dropped argument is `null` nothing is lost, so the error is now marked `severity: "warning"` instead of failing a program that renders in full. When a dropped argument carries a value the issue stays an error, because something the model wrote is never shown. The dropped arguments are also carried on the error (`dropped`) and named in the message, so hosts and autofix loops can tell a harmless trailing `null` from a real loss without re-parsing the statement.
