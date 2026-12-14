---
"@openuidev/intelligent-ui-library": patch
"@openuidev/lang-core": patch
---

Fix Intelligent UI component issues found in QA. Fields bound to a list item or object field (`$names[0]`, `$form.name`) now read and write that item. A string that spans lines is now unescaped like a one-line string. The prompt tells the model to put formulas in Math, not in `$...$` inside text. The `@Payment` description spells out that its rate is percent per period, with a mortgage example. A Row of Buttons wraps when narrow, and full-width Buttons in a Row share it. Box's description shows where width and height sit, with counted examples. A flex Box beside text no longer shrinks to its padding. Math renders `\frac`, `\beta` and the like written with one backslash, and its description asks for doubled backslashes. The prompt asks the model to close every bracket before the next statement. The prompt says "surface" is a see-through tint, not a color for text, icons or covering shapes. The prompt says "info" is neutral ink and its example drawings highlight with a chart color. A Caption label before a Spacer no longer breaks mid-word beside a long value.
