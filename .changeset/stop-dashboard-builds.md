---
"@openuidev/react-headless": minor
"@openuidev/react-ui": minor
"@openuidev/assistant-ui": patch
---

The chat's Stop button also stops the dashboards the reply was building: a new one is deleted, and one being edited keeps its saved version. Closing the tab or switching threads doesn't stop them.

- New `useArtifactStop()` in `@openuidev/react-ui/cloud`, for the Stop button of your own chat.
- New `stopArtifactBuild(storage, id)` in react-headless, which react-ui now needs (react-headless >=0.21.0).
