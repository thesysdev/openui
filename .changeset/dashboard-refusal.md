---
"@openuidev/react-headless": patch
"@openuidev/react-ui": patch
---

A dashboard build where the model only explains why it won't build one is no longer shown as a failure. `LiveArtifactRenderer` shows what the model said as a neutral note, with nothing to open, and the card isn't listed as an artifact. `useArtifactRenderer()` and the artifact stream have a new `refusal` field, and the new `PreviewRefusal` and `Refusal` parts render it.
