---
"@openuidev/react-ui": patch
---

`useArtifactList` shows a new artifact, such as a dashboard the chat just made, without the app calling `refresh()`: a `LiveArtifactRenderer` that opens an artifact no mounted list has loaded refreshes every list on the same storage.
