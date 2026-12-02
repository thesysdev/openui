/**
 * @internal React's building blocks over the message runtime, for `@openuidev/react-lang` only.
 * Not part of the semver promise; not in the README or PUBLIC-API. Ports use `./runtime`
 * (`createMessageRuntime`'s port-facing API) and may not import this entry.
 */

/** @internal */
export { phasesOf } from "./message/runtime";
/** @internal */
export type { MessagePhases, ParsedResponse, SettledScripts } from "./message/runtime";
/** @internal */
export type { ErrorInput } from "./message/errors";
/** @internal */
export type { FieldAccess, GetFieldValue, SetFieldValue } from "./message/state";
