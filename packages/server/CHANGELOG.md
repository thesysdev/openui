# @openuidev/server

## 0.9.5

### Patch Changes

- Updated dependencies []:
  - @openuidev/lang-core@1.4.3

## 0.9.4

### Patch Changes

- [#2013](https://github.com/thesysdev/openui/pull/2013) [`da4693b`](https://github.com/thesysdev/openui/commit/da4693b5e0165f7380c05e2f3ff0b610000bbdaa) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `dashboards.tools()` gives the agent new guidance, modeled on a production dashboards app: the create prompt describes what the user wants to see, who it's for and which data to use. It doesn't list sections, charts or filters, and leaves the queries and date ranges to the dashboard model, which explores the data itself. The descriptions also tell the agent to say when a build fails, never describe a change that didn't happen, and wait when a dashboard is still being built.

## 0.9.3

### Patch Changes

- Updated dependencies [[`6f944ef`](https://github.com/thesysdev/openui/commit/6f944efdde20402dec478b871ded52349c5b81c3)]:
  - @openuidev/lang-core@1.3.1

## 0.9.2

### Patch Changes

- [#1730](https://github.com/thesysdev/openui/pull/1730) [`760f25f`](https://github.com/thesysdev/openui/commit/760f25fabadb57c8467f754ab72f43277840d95c) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `defineDashboard` takes `toolChoice: "none"` to build each dashboard in one request, without calling your tools or running scripts first. For apps whose own agent has already looked at the data.

## 0.9.1

### Patch Changes

- [#1958](https://github.com/thesysdev/openui/pull/1958) [`29d1ffa`](https://github.com/thesysdev/openui/commit/29d1ffaf6eaa7dde13b033b2b8bfc95348cdd2be) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `OpenUIApiError.code` falls back to the error's `type` when `code` is missing or only holds the HTTP status, so more failures carry a named reason instead of `http_error`.

## 0.9.0

### Minor Changes

- [#1794](https://github.com/thesysdev/openui/pull/1794) [`d89a765`](https://github.com/thesysdev/openui/commit/d89a765653f372a0ec1e673681d43a44ee238f61) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboards: a plain `create` or `edit` (and the dashboard tools without `stream`) now waits until the dashboard is saved or failed, and returns the message saying which, instead of returning once generation starts. A failed build is no longer missed. A plain `create` refused once it has started (no credits, or an unknown model) now returns "Couldn't create the dashboard: …" instead of throwing. The call often takes a minute or more, so give the route that makes it a long enough timeout. The tools' reply reminder now asks the model to name the dashboard only if it was built, so a failed build isn't reported as ready.

### Patch Changes

- [#1915](https://github.com/thesysdev/openui/pull/1915) [`cb7413a`](https://github.com/thesysdev/openui/commit/cb7413a67678fe60e15bc679c38d7d163f701c7b) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboard calls (`create`, `edit`, `get` and their tools) now throw `OpenUIApiError` with `invalid_input` for a missing user id or bad group ids, like their other bad arguments. `interpreter.execute` still throws `ToolExecutionError`.

  `create` and `edit` now refuse an empty or blank `title` (create) or `prompt` with `invalid_input`, instead of building a dashboard with a blank or missing title.

## 0.8.0

### Minor Changes

- [#1894](https://github.com/thesysdev/openui/pull/1894) [`5a35151`](https://github.com/thesysdev/openui/commit/5a351515c0d6eb41e90b3c19d01b6520995c97e9) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `openui.search`: web and image search through the Gateway, plus `search.tools()` (`web_search`, `image_search`) for your agent.

## 0.7.0

### Minor Changes

- [#1858](https://github.com/thesysdev/openui/pull/1858) [`4b7f6e0`](https://github.com/thesysdev/openui/commit/4b7f6e0941cbe7223a9b5c14320c4b6dad704694) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Re-export `generateSystemPrompt` (and its `SystemPromptSpec`, `SystemPromptOptions`, `CloudPromptOptions` types) from `@openuidev/lang-core`, so servers can build the system prompt without installing lang-core themselves.

### Patch Changes

- [#1808](https://github.com/thesysdev/openui/pull/1808) [`1d0c9f5`](https://github.com/thesysdev/openui/commit/1d0c9f5625ea703e765ee4af41e7eebe65b52704) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Input errors the SDK raises itself (`invalid_input`) now carry `status: 400`, so `error.status ?? 500` answers 400 rather than 500.
- Updated dependencies [[`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221), [`41b0cbf`](https://github.com/thesysdev/openui/commit/41b0cbf6e1f97e733041c43f3720cd1c5692e559), [`fd88769`](https://github.com/thesysdev/openui/commit/fd88769bc0af634e3c845918dd3c49187104d10a), [`026b3d6`](https://github.com/thesysdev/openui/commit/026b3d6e57e47c9cdc6fcfc1905210c863f10296), [`4cabaf6`](https://github.com/thesysdev/openui/commit/4cabaf6e3c8e572fb977062191d663e7b760e5fa), [`560f24d`](https://github.com/thesysdev/openui/commit/560f24ddd3161884d2c65f0011e9f852b6a20221)]:
  - @openuidev/lang-core@1.3.0

## 0.6.1

### Patch Changes

- [#1736](https://github.com/thesysdev/openui/pull/1736) [`72f3f77`](https://github.com/thesysdev/openui/commit/72f3f77e7bae97f77863ebf6347484408180acea) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboards ship their agent tools: `dashboards.tools()` returns `create_dashboard`, `edit_dashboard` and `get_dashboard`, ready for your agent (the AI SDK takes them as is; LangChain, Mastra and OpenAI Agents in one line). `{ stream: true }` makes each `execute` an async generator function, for frameworks that support tool streaming such as the AI SDK and LangChain. `signal` cancels the calls.

## 0.6.0

### Minor Changes

- [#1720](https://github.com/thesysdev/openui/pull/1720) [`959a514`](https://github.com/thesysdev/openui/commit/959a514c328709e765407cd3d307560d267400f6) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add Autofix to `OpenUIClient`: `openui.chat.createAutofix({ library })` and `openui.ai.createAutofix({ library })` each return `{ fix, stream }`. They use the client's key, `baseUrl` and `fetch`. Deprecate the standalone `createAutofix` from `@openuidev/server/openai` and `@openuidev/server/vercel`; it still works. `openai` and `ai` are now optional peers, for these types.

  Export `AutofixError` and the Autofix types from the root, `/openai` and `/vercel`. Each is one class across entries, so `instanceof AutofixError` works whichever entry you import it from.

  Autofix with a missing or empty `apiKey` now fails before sending a request, with `AutofixError` code `missing_api_key`. Before, it sent `Bearer undefined` and failed with `http_error` 401.

- [#1707](https://github.com/thesysdev/openui/pull/1707) [`072b9d7`](https://github.com/thesysdev/openui/commit/072b9d7b2a6fd828a8bbb907729cf0c412c46314) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `openui.conversations` to manage conversations and their items with the API key: `list`, `create`, `get`, `update`, `delete`, and `items.list` / `create` / `get` / `update`. `create` names the owner with `userId` (and the client's `appId`), so the user's frontend token can read the conversation, and `list` takes `userId` to list only theirs. Calls by id act as your org: check a conversation's `userId` before trusting an id from the browser.

  Add `openui.chat.conversations` and `openui.langgraph.conversations`: the same calls, with items in your SDK's messages, in and out. `items.create` takes Chat Completions or LangChain messages and resolves with the turn as stored, in the same format; `items.list` reads the whole thread back as them. For LangGraph, both return plain `{ role, content }` messages that `graph.invoke` takes, and `items.create` takes those too.

  Deprecate `storeChatCompletionHistory`, `chatCompletionMessagesToItems`, `storeLangGraphHistory` and `langGraphMessagesToItems` in favour of those. They still work; `storeChatCompletionHistory` and `storeLangGraphHistory` now throw `OpenUIApiError` (with `code` and `status`) instead of a plain `Error`, and `@openuidev/server/langgraph` no longer loads `@langchain/core` at runtime.

## 0.5.3

### Patch Changes

- [#1715](https://github.com/thesysdev/openui/pull/1715) [`8b5ad9c`](https://github.com/thesysdev/openui/commit/8b5ad9c5689390c58ffaf8a29dc319107e7c92de) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `instructions` to `openui.defineDashboard()`: your business context as a plain string, such as what the business does, who reads the dashboards, your terms, calendar and units. It's the same for every user and goes with every dashboard create and edit. `promptOptions.preamble` keeps working.

## 0.5.2

### Patch Changes

- [#1678](https://github.com/thesysdev/openui/pull/1678) [`701c650`](https://github.com/thesysdev/openui/commit/701c6503d21cd5a3f06905aeee11308edfa94aa0) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Dashboards are built on `/v1/dashboard/chat/completions`, which needs an OpenUI Cloud that has it. While a dashboard is built, the model can call your data tools and save and run its own data scripts against them, so charts and tables match the data's real shape and every script has run once before the dashboard is saved. `create` and `edit` now return after these rounds, so they take longer and call your tools during the build.

  `create` and `edit` take `{ stream: true }` and then yield two messages: one as soon as the dashboard has an id, so renderers can show it building, and one once it is saved or failed. Without it, they resolve once the dashboard starts generating, after the rounds (typically 20-45 s), and a plain `edit` won't report a failure after that. Both need a route timeout long enough for the rounds.

  `defineDashboard` takes `reasoningEffort` (`"minimal" | "low" | "medium" | "high"`), sent as `reasoning_effort` with every round, for models that can think.

  `defineDashboard` takes `maxToolRounds`: how many rounds of tool calls the model may make before it must write the dashboard (OpenUI Cloud's default: 20). With `0` the model calls none of your tools directly; it still saves and runs its data scripts, which call them.

- Updated dependencies [[`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66), [`cebe02b`](https://github.com/thesysdev/openui/commit/cebe02b1c38eb7177a69d49fd7cf10a5f8a20b66), [`681d0aa`](https://github.com/thesysdev/openui/commit/681d0aae34b7412e24e117953453241ab4788c6f)]:
  - @openuidev/lang-core@1.2.0

## 0.5.1

### Patch Changes

- [#1702](https://github.com/thesysdev/openui/pull/1702) [`481e3f0`](https://github.com/thesysdev/openui/commit/481e3f05e9bd5ce9b44c073ce3da0d440f7de59b) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `storeChatCompletionHistory` and `storeLangGraphHistory` (and their `…ToItems` converters) store a tool call only together with its result. A turn stopped mid tool call used to save the call on its own, and the model API then rejected every later message in that thread. Now the turn is saved without that call. Results without a call are dropped too.

## 0.5.0

### Minor Changes

- [#1677](https://github.com/thesysdev/openui/pull/1677) [`526efee`](https://github.com/thesysdev/openui/commit/526efee96c04111ed52babe0ebc8c949c5432df3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `openui.artifacts` to list, read, update, delete, pin, unpin, share, and unshare saved artifacts from your server. Without `userId`, a call covers your whole org; with it (and the user's `groupIds`), the call acts as that user and gets what their frontend token would. Artifacts carry `isOwner`, `isEditable`, and, for editors, their `shares`; `list` takes `isOwner`. Dashboards add `get`, for an agent's `get_dashboard` tool: it reads a dashboard as the user in `context`.

## 0.4.4

### Patch Changes

- [#1659](https://github.com/thesysdev/openui/pull/1659) [`1f4f17b`](https://github.com/thesysdev/openui/commit/1f4f17ba4905a2ece9d55558c4dff8acd54ad9e3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `createFrontendToken` and the dashboard `context` take an optional `groupIds`: the groups the user is in, from your own system. Dashboards shared with one of those groups open, edit and run for the user. The token sends them as `group_ids`, and so do `dashboards.edit` and `interpreter.execute`; `dashboards.create` doesn't. `groupIds`, when set, must be an array of non-empty strings.

## 0.4.3

### Patch Changes

- [#1630](https://github.com/thesysdev/openui/pull/1630) [`4d24e02`](https://github.com/thesysdev/openui/commit/4d24e0205a0110c641d02b9ace168e45ccc58d9c) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboard `create` and `edit` send the client's `appId` as `app_id` again, next to `user_id`, as the frontend token 0.4.1 minted carried it. With an `appId` set, dashboards made before 0.4.2 stay editable, and frontend tokens minted with that `appId` can open new ones.

## 0.4.2

### Patch Changes

- [#1616](https://github.com/thesysdev/openui/pull/1616) [`e92b25f`](https://github.com/thesysdev/openui/commit/e92b25f8b7346501d45310ffdd89a3622fddbc89) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboard `create` and `edit` now send `context.userId` to OpenUI Cloud as `user_id`, instead of minting a frontend token for the user first. One request per call instead of two. The client's `appId` is no longer attached to dashboards.
- Updated dependencies []:
  - @openuidev/lang-core@1.1.1

## 0.4.1

### Patch Changes

- [#1560](https://github.com/thesysdev/openui/pull/1560) [`2454f68`](https://github.com/thesysdev/openui/commit/2454f68c133cf0cf2ce65e4817af408c0751d155) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Dashboard scripts can make more tool calls per run.

## 0.4.0

### Minor Changes

- [#1488](https://github.com/thesysdev/openui/pull/1488) [`afb41d5`](https://github.com/thesysdev/openui/commit/afb41d5cf252842b9a54cf8d512acfd928428d79) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `OpenUIClient`: define a dashboard once with `defineDashboard`, create and edit dashboards from your agent, run their data tools with `interpreter.execute`, and mint frontend tokens.

## 0.3.0

### Minor Changes

- [#1348](https://github.com/thesysdev/openui/pull/1348) [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - OpenUI Lang 1.0.

  - Upgrade `@openuidev/lang-core` and `@openuidev/react-lang` together, and together with the server that generates the system prompt. A 1.0 prompt teaches bare action steps (`@ToAssistant("Hi")` without `Action([...])`), which a 0.x client does not run.
  - react-ui 0.18 requires react-lang 1.0 (peer `>=1.0.0 <2.0.0`); upgrade them together.
  - browser-bundle 0.2 bundles react-lang 1.0 and react-ui 0.18.
  - server 0.3 uses lang-core 1.0 for autofix (parser and system prompt); stay on server 0.2 with a 0.x client. Autofix ignores warnings and accepts a ternary entry, so a program that renders does not start a fix round.
  - vue-lang, svelte-lang and angular-lang stay on 0.4 (OpenUI Lang 0.x). Keep `@openuidev/lang-core` ^0.4 for the prompts they render.
  - A program whose `root` statement is written last shows nothing while it streams, until the `root` line arrives. Write `root` first, as the system prompt asks.
  - A cut-off output that never reached its `root` statement, or any statement calling the root component, now renders blank instead of a partial tree.

### Patch Changes

- Updated dependencies [[`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2), [`9e76b1d`](https://github.com/thesysdev/openui/commit/9e76b1d0b48238e339918c5097f3adc54d88eba2)]:
  - @openuidev/lang-core@1.0.0

## 0.2.0

### Minor Changes

- [#1268](https://github.com/thesysdev/openui/pull/1268) [`f1f66c4`](https://github.com/thesysdev/openui/commit/f1f66c4266d6d76d73b94530b32653fecd1f6c01) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add optional Renderer slots for content, query loading, errors, and retry controls. Keep `queryLoader` supported on `Renderer` and `A2UIRenderer`. Preserve the default loading spinner; error/retry views render nothing unless supplied by the application.

  Preserve the existing query lifecycle while waiting for generation to finish. Keep mounted input state through retries and refresh query results when generated scripts change.

### Patch Changes

- Updated dependencies []:
  - @openuidev/lang-core@0.4.0

## 0.1.1

### Patch Changes

- [#1325](https://github.com/thesysdev/openui/pull/1325) [`23f985a`](https://github.com/thesysdev/openui/commit/23f985af5c706788da4ab9870425e9bbfe57c1a1) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add LangGraph message conversion and conversation-history storage through the new langgraph entry point.
- Updated dependencies [[`7c8f5e9`](https://github.com/thesysdev/openui/commit/7c8f5e9ae2e914063f7b47fc131fd46a7e178985)]:
  - @openuidev/lang-core@0.3.2

## 0.1.0

### Minor Changes

- [#1194](https://github.com/thesysdev/openui/pull/1194) [`68c9280`](https://github.com/thesysdev/openui/commit/68c9280106387f5a4571408c03501bff82a1b450) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `createAutofix` from `@openuidev/server/openai` for Chat Completions and
  `@openuidev/server/vercel` for Vercel AI SDK UI message streams.
  Both expose `fix({ generation, messages, signal })` for completed text.
  Streaming uses `chat.completions({ stream, messages, signal })` for Chat Completions,
  `responses()` for OpenAI Responses (not yet supported), and `ai({ stream, messages, signal })`
  for Vercel AI SDK UI message streams. Validate locally and call Autofix only for invalid UI.
  Streaming appends the complete corrected program as native text deltas before completion,
  preserving tool calls and metadata. A closed ```openui-lang fence is held back so the
  repair is inserted inside that same fence. The Vercel AI SDK 7 helper accepts
  `toUIMessageStream({ stream: result.stream })` output and returns AI SDK UI message SSE.
  `@openuidev/server/openai` also exports `storeChatCompletionHistory` and
  `chatCompletionMessagesToItems` (moved off the package root).
