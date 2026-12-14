---
"@openuidev/intelligent-ui-library": patch
"@openuidev/lang-core": patch
---

Fix Intelligent UI component issues found in QA. Fields bound to a list item or object field (`$names[0]`, `$form.name`) now read and write that item. A string that spans lines is now unescaped like a one-line string. The prompt tells the model to put formulas in Math, not in `$...$` inside text.
