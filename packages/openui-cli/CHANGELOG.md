# @openuidev/cli

## 0.6.7

### Patch Changes

- [#2108](https://github.com/thesysdev/openui/pull/2108) [`5b9dc3d`](https://github.com/thesysdev/openui/commit/5b9dc3dbfb762894a98d3fa5a59c6c1405cf5070) Thanks [@zahlekhan](https://github.com/zahlekhan)! - Allow `openui generate-api-key` to launch a local browser from non-interactive shells outside CI. When the 10-minute sign-in window expires, the CLI offers a fresh link in interactive terminals and shows how to try again in scripts.

- [#2103](https://github.com/thesysdev/openui/pull/2103) [`b9ed7d2`](https://github.com/thesysdev/openui/commit/b9ed7d22afcdb964241ae584d20343eef964e049) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `openui create` can create a project even when GitHub is unreachable or git isn't installed.

  - When an example can't be downloaded, `create` offers the OpenUI Cloud template instead. A coding agent gets the question to ask its user and the command to run.
  - Telemetry records which download step failed and whether it timed out, and a sign-in that times out is reported as `OIDC_TIMEOUT`.
  - The browser sign-in waits 10 minutes instead of 5.
  - Pressing Ctrl+C at a prompt is reported as a cancel, not a failure.

## 0.6.6

### Patch Changes

- [#1986](https://github.com/thesysdev/openui/pull/1986) [`7391a9a`](https://github.com/thesysdev/openui/commit/7391a9a838258f6c74f9d10654955184bfc8ed60) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - When `openui create` runs from a coding agent and no API key was added, its closing message tells the agent to run `generate-api-key` itself in the background and to ask the user to approve the sign-in tab.

## 0.6.5

### Patch Changes

- [#1966](https://github.com/thesysdev/openui/pull/1966) [`2a30ca8`](https://github.com/thesysdev/openui/commit/2a30ca8c85444f273eed3ba756c50d343e5a08b8) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `generate-api-key` runs when a coding agent is detected on your own machine: the browser sign-in opens for you, and the key is written to `.env` without being printed. In CI, over SSH, on Linux without a display, or with no terminal and no agent, it still stops with the "run this in a terminal" message. `openui create` accepts the same project name as an argument and with `--name`.

## 0.6.4

### Patch Changes

- [#1868](https://github.com/thesysdev/openui/pull/1868) [`41b22dd`](https://github.com/thesysdev/openui/commit/41b22dd83c86d4745ef11a7e20262d50be08acba) Thanks [@ankit-thesys](https://github.com/ankit-thesys)! - Keep `openui create` running while it waits to retry. Report local Git failures without a network warning, skip retries for permanent HTTP errors, and identify failures writing the project's environment file after sign-in.

## 0.6.3

### Patch Changes

- [#1583](https://github.com/thesysdev/openui/pull/1583) [`fe9171c`](https://github.com/thesysdev/openui/commit/fe9171c769cafa2d0ac9606d856e210d87782140) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `setup-agent` no longer adds a refresh-note comment to `AGENTS.md`. The refresh command now lives at the end of the OpenUI skill itself.

- [#1584](https://github.com/thesysdev/openui/pull/1584) [`7864d61`](https://github.com/thesysdev/openui/commit/7864d615c5feac91e244daf4205992f42f497d63) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `openui create` usage analytics now record why sign-in was skipped, which prompt a cancel came from, how long the catalog and template or example clones take, and when the dev server is ready. The create funnel's existing steps are unchanged.

- [#1574](https://github.com/thesysdev/openui/pull/1574) [`4fd85e4`](https://github.com/thesysdev/openui/commit/4fd85e4c8b9b42feb579763c7f07ef857aaf9f09) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `openui create` now signs you in as the last step, after scaffolding and installing: press any key to generate an API key, or `Esc` to finish without one and add it later with `generate-api-key`. A `THESYS_API_KEY` already exported in your shell skips sign-in.

## 0.6.2

### Patch Changes

- [#1569](https://github.com/thesysdev/openui/pull/1569) [`c67cfc7`](https://github.com/thesysdev/openui/commit/c67cfc71a09ecc5bf0a0f34edb21eb4d428eed47) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `openui create --example` now installs dependencies and, in a terminal with an API key set, starts the development server, like the default template. Examples with several apps still print per-app steps.

## 0.6.1

### Patch Changes

- [#1499](https://github.com/thesysdev/openui/pull/1499) [`6fbaf91`](https://github.com/thesysdev/openui/commit/6fbaf91fb31fa3ad4008718540ca2fe24eb4d60c) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - The CLI and lang-core now read and write the shared `~/.config/openui/telemetry.json` through one module. The file is written atomically and only when something in it changed, so the two packages no longer overwrite each other's fields ([#1475](https://github.com/thesysdev/openui/pull/1475)).

## 0.6.0

### Minor Changes

- [#1384](https://github.com/thesysdev/openui/pull/1384) [`da58df6`](https://github.com/thesysdev/openui/commit/da58df6a98b3a224e2f4cbae9557d48b296b970e) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `create .` scaffolds into the current folder when it's empty, naming the project after the folder.

- [#1384](https://github.com/thesysdev/openui/pull/1384) [`da58df6`](https://github.com/thesysdev/openui/commit/da58df6a98b3a224e2f4cbae9557d48b296b970e) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Remove the agent-skill install step and `--skill` from `create`. New projects now get an `AGENTS.md` copied from the OpenUI skill; `--no-skill` leaves it out and suggests `npx skills add thesysdev/skills` instead. Agent runs point to the project README.

- [#1384](https://github.com/thesysdev/openui/pull/1384) [`da58df6`](https://github.com/thesysdev/openui/commit/da58df6a98b3a224e2f4cbae9557d48b296b970e) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Add `setup-agent`, which adds the OpenUI skill to an existing project's `AGENTS.md` (or creates it); rerun it to refresh.

### Patch Changes

- [#1384](https://github.com/thesysdev/openui/pull/1384) [`da58df6`](https://github.com/thesysdev/openui/commit/da58df6a98b3a224e2f4cbae9557d48b296b970e) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `generate --spec` now includes the library file's `promptOptions` export in the spec.

## 0.5.3

### Patch Changes

- [#1411](https://github.com/thesysdev/openui/pull/1411) [`60ab506`](https://github.com/thesysdev/openui/commit/60ab506ce3edb552680fb231cc5b360d6ae16127) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Stop `create` from hanging or failing when a coding agent or a non-interactive shell runs it. Agents are detected from `--agent-name` or, via `@vercel/detect-agent` plus a few extra markers, from the environment their harness sets. With nobody to answer prompts, a plain `create` now takes the defaults (OpenUI Cloud template, LangGraph, `openui-agent` or the next free name) instead of erroring on a missing template arg, skips Cloud sign-in, and ends with a `generate-api-key` hint that uses the invoking package manager.

## 0.5.2

### Patch Changes

- [#1336](https://github.com/thesysdev/openui/pull/1336) [`adc0234`](https://github.com/thesysdev/openui/commit/adc023433e0ebfd4e1fd33a48b12ee8b2cace8bb) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Offer browser sign-in and API key generation when scaffolding OpenUI examples. Read the primary key and destination from the example catalog's nested `env` object, including backend `.env` files and `.env.local`, and preserve other environment settings.

- [#1342](https://github.com/thesysdev/openui/pull/1342) [`9aa0771`](https://github.com/thesysdev/openui/commit/9aa077167a9788fb5c053732f01d63bae0894ec4) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Let `create --example` scaffold from other `thesysdev` GitHub repositories, and add Open Intelligent UI to the example catalog.

## 0.5.1

### Patch Changes

- [#1322](https://github.com/thesysdev/openui/pull/1322) [`6fb4741`](https://github.com/thesysdev/openui/commit/6fb4741c261cafcefa012c962b00b3686756a4a3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Make LangGraph the default starter using Chat Completions and remove the minimal OpenAI SDK template. Persist completed turns in Cloud starters with the published server package.

## 0.5.0

### Minor Changes

- [#1266](https://github.com/thesysdev/openui/pull/1266) [`17be496`](https://github.com/thesysdev/openui/commit/17be4966d31ac92b86a9670feeac5c48d08c1277) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Add `openui feedback` command for sending anonymous feedback.

## 0.4.1

### Patch Changes

- [#1223](https://github.com/thesysdev/openui/pull/1223) [`b7d6a72`](https://github.com/thesysdev/openui/commit/b7d6a72c4d49ca38b0292c19452b28eecd1aa0cc) Thanks [@devin-ai-integration](https://github.com/apps/devin-ai-integration)! - Add a preflight git check with per-OS install hints, retry network failures with backoff during source checkout, catalog fetch, and dependency installation, and record retry attempts in failure telemetry alongside a new `cli_network_retry` event.

## 0.4.0

### Minor Changes

- [#1174](https://github.com/thesysdev/openui/pull/1174) [`ac1176a`](https://github.com/thesysdev/openui/commit/ac1176a7fcfa52166ba2976b29b7af5e18435a63) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Internal restructure of the CLI: each command is a folder, shared process state is a `CliContext` passed top-down, and telemetry is a `Telemetry` class with typed per-command methods.

  `openui create --help` loads template and backend-framework names from the catalog (bundled keys if the fetch fails). `--template` and `--backend-framework` accept catalog keys only (`openui-cloud`, `openui-self-hosted`, `default`, `langgraph`, `vercel-ai-sdk`, `vercel-eve`); short names like `cloud` and `eve` no longer resolve. `--verbose` is a global flag, so it works before or after the command.

### Patch Changes

- [#1196](https://github.com/thesysdev/openui/pull/1196) [`e66b2e5`](https://github.com/thesysdev/openui/commit/e66b2e5f4e7d6927c8f17e3997ff1219bee54a12) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Stop inferring required deploy API keys from project dependencies.
