---
"@openuidev/server": patch
"openui-server": patch
---

Autofix streams now close an OpenUI block where lang-core does: at a line that starts with ``` outside a string. A code block inside a string, such as markdown text for `MarkDownRenderer`, no longer holds back the rest of the program until the model finishes, and no longer puts the repair inside that string.
