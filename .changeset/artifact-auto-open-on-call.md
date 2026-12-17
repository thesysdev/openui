---
"@openuidev/react-headless": patch
"@openuidev/react-ui": patch
---

`artifactAutoOpen` now opens an artifact's panel as soon as its tool call starts, instead of once the result arrives. The panel shows the renderer's pending state until then. It still opens at most one per reply, and a panel closed during the call stays closed when the artifact lands. New `useArtifactAutoOpen()` in react-headless, which react-ui now needs (react-headless >=0.20.7).
