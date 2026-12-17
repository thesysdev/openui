---
"@openuidev/react-ui": patch
---

Cloud artifact hooks now use the server SDK's field names: `useArtifactList` filters on `kind` and `name` and returns items with `name`, `kind` and `conversationId`; `useArtifactUpdate` renames with `name`; `useArtifactRenderer()` returns `name`. The old names (`type`, `search`, `title`, `threadId`) still work and are deprecated.
