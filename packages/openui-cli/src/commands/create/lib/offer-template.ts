import {
  CliCancelledError,
  cliErrorProperties,
  CreateError,
  isPromptCancelled,
  type CliErrorProperties,
} from "../../../lib/errors";
import { exampleFailedAgentMessage } from "./messages";
import type { CreateTelemetryClient } from "./telemetry";

/** A failed example download, as opposed to a failure while setting the example up. */
export function isDownloadError(err: unknown): boolean {
  return err instanceof CreateError && err.stage === "source_checkout";
}

/**
 * Examples have no bundled copy, so offer the built-in template instead. Returns why the
 * download failed on a yes. A no rethrows the download error.
 */
export async function offerBuiltInTemplate(params: {
  err: unknown;
  /** Unset when the examples list itself couldn't be loaded. */
  example?: string;
  interactive: boolean;
  args: string[];
  dlxCmd: string;
  tel: CreateTelemetryClient;
}): Promise<CliErrorProperties> {
  const { err, example, interactive, args, dlxCmd, tel } = params;
  const properties = cliErrorProperties(err);
  const what = example ? `download the "${example}" example` : "load the examples";
  const failure = `Couldn't ${what}: ${err instanceof Error ? err.message : String(err)}`;

  if (!interactive) {
    tel.trackExampleFallbackOffered({ answer: "handed_to_agent" }, properties);
    const { failure_stage, error_class, error_code, ...metadata } = properties;
    const message = exampleFailedAgentMessage(failure, args, dlxCmd);
    throw new CreateError(failure_stage, message, error_class, error_code, metadata);
  }

  console.info(`\n${failure}\n`);
  const { confirm } = await import("@inquirer/prompts");
  let accepted: boolean;
  try {
    accepted = await confirm({ message: "Use the OpenUI Cloud template instead?", default: true });
  } catch (promptError) {
    if (isPromptCancelled(promptError)) {
      throw new CliCancelledError("args_resolution", 0, { step_name: "example_fallback" });
    }
    throw promptError;
  }
  tel.trackExampleFallbackOffered({ answer: accepted ? "yes" : "no" }, properties);
  if (!accepted) throw err;
  // The rest of the run is a template project, not the example it started as.
  tel.registerContext({ example: undefined, project_category: undefined });
  return properties;
}
