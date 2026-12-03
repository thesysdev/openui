/**
 * @internal React's building blocks over the message runtime, for `@openuidev/react-lang` only.
 * Not part of the semver promise and not documented in the README. Ports use `./runtime`
 * (`createMessageRuntime`'s port-facing API) and may not import this entry.
 */

/** @internal */
export { phasesOf } from "./message/runtime";
/** @internal */
export type { EvaluatedTree, MessagePhases } from "./message/runtime";
/** @internal */
export type { ErrorReport } from "./message/errors";
