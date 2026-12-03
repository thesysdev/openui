---
"@openuidev/cli": patch
---

`openui create . --example <name>` no longer deletes `.git`, `.vscode`, `.claude` and the other folders it allows in the current folder. `openui create` now stops before copying if the example or template would overwrite a file that is already there, and removes what it copied if the copy fails part way.
