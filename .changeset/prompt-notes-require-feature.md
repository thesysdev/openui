---
"@openuidev/lang-core": minor
"@openuidev/react-lang": minor
"@openuidev/react-ui": patch
---

A prompt note or extra rule can now name the prompt features it assumes
(`{ text, requires: "bindings" | "toolCalls" | "builtinFunctions" }`), and is
left out when that feature is off. `openuiComponentGroups` and
`openuiAdditionalRules` use this, so a prompt built without tools no longer
carries guidance for `$variables`, `Query` or the built-in functions it does not
describe.
