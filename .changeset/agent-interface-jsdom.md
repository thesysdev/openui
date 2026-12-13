---
"@openuidev/react-ui": patch
---

Allow `<AgentInterface>` to mount, send a message and show the reply in environments without `ResizeObserver` or `Element.scrollTo`, such as jsdom tests, with no stubs. Where `ResizeObserver` is missing the composer, thread list and container keep the size they measure on mount; where `scrollTo` is missing the thread does not auto-scroll.
