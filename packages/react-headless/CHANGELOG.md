# @openuidev/react-headless

## 0.20.8

No changes in this release.

## 0.20.7

### Patch Changes

- [#1982](https://github.com/thesysdev/openui/pull/1982) [`150d56f`](https://github.com/thesysdev/openui/commit/150d56f401061d995209270be91735dfe66433f5) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - `artifactAutoOpen` now opens an artifact's panel as soon as its tool call starts, instead of once the result arrives. The panel shows the renderer's pending state until then. It still opens at most one per reply, and a panel closed during the call stays closed when the artifact lands. New `useArtifactAutoOpen()` in react-headless, which react-ui now needs (react-headless >=0.20.7).

## 0.20.6

### Patch Changes

- [#1965](https://github.com/thesysdev/openui/pull/1965) [`c3ec034`](https://github.com/thesysdev/openui/commit/c3ec034d96f42581a02dc5e407a53a7994739577) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A failed frontend-token mint shows the mint route's own error message, such as "Incorrect API key provided", instead of only the HTTP status.

## 0.20.5

No changes in this release.

## 0.20.4

No changes in this release.

## 0.20.3

No changes in this release.

## 0.20.2

No changes in this release.

## 0.20.1

No changes in this release.

## 0.20.0

### Patch Changes

- [#1713](https://github.com/thesysdev/openui/pull/1713) [`e2aa773`](https://github.com/thesysdev/openui/commit/e2aa7736700181ef47813d7238d7aa57afdc5fea) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - A dashboard build's `step` with no tools or scripts yet is kept, so a renderer shows the build as soon as it starts.

## 0.19.0

### Patch Changes

- [#1679](https://github.com/thesysdev/openui/pull/1679) [`1ff6b26`](https://github.com/thesysdev/openui/commit/1ff6b265c5af6f242b4f5949c8db36db2c51f5ea) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Open artifacts stay current. While open, a renderer checks every 30 seconds (`pollInterval` on `OpenUICloudProvider` or the renderer, at least 3s, `false` to turn off) for a newer version, a rename, or a change to the user's access, and pauses while the tab is hidden. A newer version streams in live as it's generated, the same way the person editing sees it, without losing filters; a failed edit goes back to the version before it; and the new `EditedNotice` slot says "Edited just now" once it's done. A deleted or unshared artifact clears, shows its error in the middle, and leaves every list. It keeps checking and comes back if it's shared again. Failed checks retry less often each time, at most 5 minutes apart, and at once when the tab is shown again. `useArtifactRenderer()` adds `isOwner`, `isEditable`, and `justUpdated`. Saving content with `useArtifactUpdate` loads the new version in every renderer at once. `ArtifactStorage.stream` takes `fetchLatest` and can answer `unchanged`, and artifacts carry their `version`. While an artifact is pending, the chrome bar no longer shows its own loader next to `Pending`'s.

- [#1709](https://github.com/thesysdev/openui/pull/1709) [`bbc525d`](https://github.com/thesysdev/openui/commit/bbc525d919cd622f18d6b111d4db26fb7538b94f) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - The artifact stream now reads the `step` event a dashboard's build sends while it calls data tools and saves scripts. `useArtifactStream` returns it as `step: { tools, scripts }` until the dashboard starts writing, and the new `ArtifactBuildStep` type describes it. Custom storages may yield `step` events too; ones that don't work as before.

## 0.18.12

No changes in this release.

## 0.18.11

No changes in this release.

## 0.18.10

### Patch Changes

- [#1659](https://github.com/thesysdev/openui/pull/1659) [`1f4f17b`](https://github.com/thesysdev/openui/commit/1f4f17ba4905a2ece9d55558c4dff8acd54ad9e3) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Artifacts can be shared with a user or a group, to view or edit. `useArtifactShares(id)` reads an artifact's shares, and `useArtifactShare()` and `useArtifactUnshare()` change them, showing the change at once and reverting if it fails. `useArtifactList` lists the artifacts shared with the user too, and takes `isOwner` to show only theirs (`true`) or only shared ones (`false`). Artifacts carry `isOwner`, `isEditable`, and, for users who can edit them, `shares`; `pinned` is now the user's own pin. `ArtifactStorage` gets two optional methods for this, `share` and `unshare`, and `cloudArtifactStorage` implements them.

## 0.18.9

No changes in this release.

## 0.18.8

### Patch Changes

- [#1627](https://github.com/thesysdev/openui/pull/1627) [`d3763f5`](https://github.com/thesysdev/openui/commit/d3763f531b833e804e86d2059902d3f302cc7754) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - `cacheQueryResults: false` on `useOpenuiCloudStorage` or `OpenUICloudProvider` turns off showing a dashboard's last results while it reloads. The option was described in 0.18.7 but could not be passed.

## 0.18.7

### Patch Changes

- [#1607](https://github.com/thesysdev/openui/pull/1607) [`63a9c39`](https://github.com/thesysdev/openui/commit/63a9c39c26ba0d8ad130158e8cdb69b619aa2ae9) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - A dashboard shows its last results while it reloads. Pass `cacheQueryResults: false` to `cloudArtifactStorage` to turn this off. `ArtifactStorage` gets two optional methods for this, `getQueryResults` and `putQueryResult`.

## 0.18.6

### Patch Changes

- [#1594](https://github.com/thesysdev/openui/pull/1594) [`19bb0c9`](https://github.com/thesysdev/openui/commit/19bb0c9849c3669d26da9eb5287178be7f5fb081) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - An open dashboard follows edits: the artifact stream records the versions it delivers, a reopened panel waits for the newer version before running its queries, and a query refused for an old version (`ARTIFACT_VERSION_MISMATCH`) runs again instead of showing an error, after one re-read shared by every renderer of the artifact. `useArtifactStream` gets `reportVersionMismatch`, and `onSettle` gets a `detail` with the error's code and the artifact id and version the call ran with.

## 0.18.5

No changes in this release.

## 0.18.4

No changes in this release.

## 0.18.3

No changes in this release.

## 0.18.2

### Patch Changes

- [#1487](https://github.com/thesysdev/openui/pull/1487) [`da5ea77`](https://github.com/thesysdev/openui/commit/da5ea770eb4284d8d1a08471d46f5bf6fe6a8b0f) Thanks [@AbhinRustagi](https://github.com/AbhinRustagi)! - Stream OpenUI Cloud artifacts by id. The cloud artifact storage can now stream, pin, unpin, delete and rename artifacts, and `OpenUICloudProvider` connects renderers outside `ChatProvider`.

## 0.18.1

### Patch Changes

- [#1394](https://github.com/thesysdev/openui/pull/1394) [`5186585`](https://github.com/thesysdev/openui/commit/51865854eb16e259089b736bf480b10b2e42b2ad) Thanks [@Aditya-thesys](https://github.com/Aditya-thesys)! - Update the README for OpenUI Lang 1.0: working snippets and links to the new docs pages.

- [#1327](https://github.com/thesysdev/openui/pull/1327) [`86da07f`](https://github.com/thesysdev/openui/commit/86da07f6266887ff819cd5a8e295c75b2edc8251) Thanks [@shubham-thesys](https://github.com/shubham-thesys)! - Publish a tool call before its result: `processStreamedMessage` flushes the pending assistant update before a tool result arrives, so a server-side tool's result never shows up ahead of (or without) its call.

## 0.18.0

No changes in this release.

## 0.17.1

No changes in this release.

## 0.17.0

No changes in this release.

## 0.16.3

No changes in this release.

## 0.16.2

No changes in this release.

## 0.16.1

No changes in this release.

## 0.16.0

No changes in this release.

## 0.15.0

### Patch Changes

- [#1179](https://github.com/thesysdev/openui/pull/1179) [`bad6e49`](https://github.com/thesysdev/openui/commit/bad6e492b38bfb1da05e6e6976ae6a23244a4af0) Thanks [@vishxrad](https://github.com/vishxrad)! - Export `useOpenuiCloudStorage`, `OpenuiCloudOptions`, and `OpenuiCloudFeatures` from `@openuidev/react-headless`, also available through `@openuidev/react-ui`. Cloud storage no longer requires importing the hook from `@openuidev/thesys`. The existing options, frontend-token refresh and retry behavior, conversation history, and optional artifact storage are preserved.

## 0.14.0

### Minor Changes

- [#1069](https://github.com/thesysdev/openui/pull/1069) [`f8d9b92`](https://github.com/thesysdev/openui/commit/f8d9b92ff11d7aa0789d9c57e0a2d78cce817503) Thanks [@abhithesys](https://github.com/abhithesys)! - Adopt automated release management via changesets. `react-headless` and
  `react-ui` now version together as a fixed group; this release unifies them on
  a single version line.
