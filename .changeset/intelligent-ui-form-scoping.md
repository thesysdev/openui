---
"@openuidev/react-lang": patch
"@openuidev/intelligent-ui-library": patch
---

A Form in the Intelligent UI library sends only its own fields.

- `react-lang`: `triggerAction` takes an optional `formState` that shapes what each sending step carries.
- `intelligent-ui-library`: needs the `@openuidev/react-lang` release with this option. A Form no longer sends another Form's values, sends the value an untouched field shows, and reads a value set by the same action as it is at the send.
