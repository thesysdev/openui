---
"@openuidev/server": minor
---

Add `openui.langgraph.createAutofix({ library })`, which returns `{ fix, stream }` like the Chat Completions and AI SDK versions. `stream` takes what `graph.stream(input, { streamMode: "messages" })` yields and repairs each finished AI message that didn't call tools; `toResponse()` writes the same SSE as LangGraph's `encoding: "text/event-stream"`, so `langGraphAdapter()` reads it as before. `messages` takes LangChain messages, or the plain ones `openui.langgraph.conversations` returns.

Add `openui.ai.conversations`: the conversation calls, with items as AI SDK model messages. `items.create` takes the turn (the user's message plus the run's response messages) and `items.list` reads the whole thread back as messages `streamText` and `generateText` take.

Fix Autofix streams when a closing fence arrives split across chunks (for example "``" then "`"): the first backticks were already sent, so the repair landed inside a broken fence. Autofix now holds a possible closer until the next chunk shows what it is.
