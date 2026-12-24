# openui-server

## 0.9.5

### Patch Changes

- [#2075](https://github.com/thesysdev/openui/pull/2075) [`b4c0630`](https://github.com/thesysdev/openui/commit/b4c063069a238f066eac6f9f0c8b03cd5680aab5) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `generate_system_prompt(library=...)` now builds the full openui-lang system prompt without requiring `cloud=True`, matching `@openuidev/server`. It reads `promptOptions` from the spec, lets `prompt_options` override them key by key, and appends `instructions` after the prompt. `cloud=True` still works and is deprecated.

## 0.9.4

### Patch Changes

- [#2013](https://github.com/thesysdev/openui/pull/2013) [`da4693b`](https://github.com/thesysdev/openui/commit/da4693b5e0165f7380c05e2f3ff0b610000bbdaa) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `dashboards.tools()` gives the agent new guidance, modeled on a production dashboards app: the create prompt describes what the user wants to see, who it's for and which data to use. It doesn't list sections, charts or filters, and leaves the queries and date ranges to the dashboard model, which explores the data itself. The descriptions also tell the agent to say when a build fails, never describe a change that didn't happen, and wait when a dashboard is still being built.

- [#2013](https://github.com/thesysdev/openui/pull/2013) [`da4693b`](https://github.com/thesysdev/openui/commit/da4693b5e0165f7380c05e2f3ff0b610000bbdaa) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `define_dashboard` takes `tool_choice="none"` to build each dashboard in one request, without calling your tools or running scripts first, as `toolChoice` does in `@openuidev/server`.

## 0.9.3

### Patch Changes

- [#1974](https://github.com/thesysdev/openui/pull/1974) [`6f944ef`](https://github.com/thesysdev/openui/commit/6f944efdde20402dec478b871ded52349c5b81c3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `generateSystemPrompt({ cloud: true })` and Python's `generate_system_prompt` now send a spec's own `promptOptions` (written by `openui generate --spec`) as `systemPromptOptions` instead of inside `chatLibrary`, where OpenUI Cloud rejected it. Passing prompt options in both the spec and the option now throws.

## 0.9.2

No changes in this release.

## 0.9.1

### Patch Changes

- [#1958](https://github.com/thesysdev/openui/pull/1958) [`29d1ffa`](https://github.com/thesysdev/openui/commit/29d1ffaf6eaa7dde13b033b2b8bfc95348cdd2be) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `OpenUIApiError.code` falls back to the error's `type` when `code` is missing or only holds the HTTP status, so more failures carry a named reason instead of `http_error`.

## 0.9.0

### Minor Changes

- [#1794](https://github.com/thesysdev/openui/pull/1794) [`d89a765`](https://github.com/thesysdev/openui/commit/d89a765653f372a0ec1e673681d43a44ee238f61) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboards: a plain `create` or `edit` (and the dashboard tools without `stream`) now waits until the dashboard is saved or failed, and returns the message saying which, instead of returning once generation starts. A failed build is no longer missed. A plain `create` refused once it has started (no credits, or an unknown model) now returns "Couldn't create the dashboard: …" instead of throwing. The call often takes a minute or more, so give the route that makes it a long enough timeout. The tools' reply reminder now asks the model to name the dashboard only if it was built, so a failed build isn't reported as ready.

### Patch Changes

- [#1915](https://github.com/thesysdev/openui/pull/1915) [`cb7413a`](https://github.com/thesysdev/openui/commit/cb7413a67678fe60e15bc679c38d7d163f701c7b) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Dashboard calls (`create`, `edit`, `get` and their tools) now throw `OpenUIApiError` with `invalid_input` for a missing user id or bad group ids, like their other bad arguments. `interpreter.execute` still throws `ToolExecutionError`.

  `create` and `edit` now refuse an empty or blank `title` (create) or `prompt` with `invalid_input`, instead of building a dashboard with a blank or missing title.

- [#1905](https://github.com/thesysdev/openui/pull/1905) [`1e48099`](https://github.com/thesysdev/openui/commit/1e48099628c80956c88a495553ab64945b6db6cb) Thanks [@anascherif](https://github.com/anascherif), [@mr-codastic](https://github.com/mr-codastic)! - Serialize `NaN`, `Infinity`, and `-Infinity` floats in `json_text` as `null` to match JavaScript's `JSON.stringify` and `@openuidev/server`, so Python data tools returning non-finite floats (such as pandas `DataFrame.to_dict("records")` with missing values) succeed during dashboard builds and script runs.

## 0.8.0

### Minor Changes

- [#1894](https://github.com/thesysdev/openui/pull/1894) [`5a35151`](https://github.com/thesysdev/openui/commit/5a351515c0d6eb41e90b3c19d01b6520995c97e9) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `openui.search`: web and image search through the Gateway, plus `search.tools()` (`web_search`, `image_search`) for your agent.
