import type { ArtifactStreamError, ArtifactStreamErrorCode } from "@openuidev/react-headless";
import type { OpenUIError } from "@openuidev/react-lang";

/** Why an artifact can't be shown, with `source: "artifact"`. */
export type ArtifactError = ArtifactStreamError;
export type ArtifactErrorCode = ArtifactStreamErrorCode;

/** The first failed data tool in `Renderer`'s errors, with the tool's own message. */
export function failedCallOf(errors: OpenUIError[]): OpenUIError | null {
  const failed = errors.find(({ source }) => source === "query" || source === "mutation");
  if (!failed) return null;
  const { source, toolName } = failed;
  const prefix = `${source === "query" ? "Query" : "Mutation"} "${toolName}" failed: `;
  const message = failed.message.startsWith(prefix)
    ? failed.message.slice(prefix.length)
    : failed.message;
  return { source, code: "tool-error", message, toolName };
}
