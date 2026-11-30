---
"@openuidev/react-headless": minor
---

Outbound formats now carry AG-UI image parts as structured content instead of
silently degrading them to empty text when a message goes back to a provider:

- openai: image parts map to `image_url` (data URI or absolute URL), matching
  the existing binary-part path
- openai-conversation: image parts map to `input_image` with `detail: "auto"`
- langgraph: outbound human messages keep LangChain-style `image_url` parts
  instead of collapsing to a text-only string (text-only messages still
  serialize to a plain string)

Vercel AI already mapped image parts; it now has tests for the data- and
url-source cases, colocated per format like the rest of the suite.
