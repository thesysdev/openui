---
"@openuidev/react-lang": patch
"@openuidev/react-ui": patch
---

Form inputs submit the default values they show. An untouched RadioGroup, Slider, CheckBoxGroup or SwitchGroup now sends its default in the action's form state, and a required one accepts it. `useStateField` takes the default as an optional third argument; it is added to the form state while the field is mounted and is never written to the store.
