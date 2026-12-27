import {
  CliCancelledError,
  CreateError,
  isPromptCancelled,
  type CliErrorProperties,
} from "../../../lib/errors";
import { resolveArgs } from "../../../lib/resolve-args";
import type { RetryAttemptInfo } from "../../../lib/retry";
import type { OverlayName, TemplateName } from "./create-types";
import {
  featuredExamples,
  findExample,
  groupedExampleChoices,
  loadExamplesCatalog,
  rejectConflictingScaffoldSelectors,
  type ExampleProject,
} from "./examples-catalog";
import { firstAvailableName, resolveAvailableTarget, resolveCurrentDirTarget } from "./target-dir";
import type { CreateTelemetryClient } from "./telemetry";
import {
  bundledTemplatesCatalog,
  DEFAULT_TEMPLATE_KEY,
  findCatalogOverlay,
  findCatalogTemplate,
  loadTemplatesCatalog,
  type CatalogOverlay,
  type CatalogTemplate,
} from "./templates-catalog";

const DEFAULT_PROJECT_NAME = "openui-agent";
export const DEFAULT_BACKEND_FRAMEWORK: OverlayName = "langgraph";

export function rejectConflictingImmediateFlags(args: string[]): void {
  const separatorIndex = args.indexOf("--");
  const optionArgs = separatorIndex === -1 ? args : args.slice(0, separatorIndex);
  const hasImmediate = optionArgs.some((arg) => arg === "--immediate" || arg === "-i");
  const hasNoImmediate = optionArgs.includes("--no-immediate");
  if (hasImmediate && hasNoImmediate) {
    throw new CreateError("bad_args", "--immediate and --no-immediate cannot be used together.");
  }
}

export type TemplateSelection = {
  template: TemplateName;
  templateEntry: CatalogTemplate;
  /** Why the bundled catalog was used; unset when it came from GitHub. */
  downloadFailure?: CliErrorProperties;
};

export type CreateCatalog = {
  examples: ExampleProject[];
  /** Why the examples list couldn't be loaded, when a run needed it. */
  examplesError?: unknown;
  /** Unset for `--example` runs, which don't need the template catalog. */
  selection?: TemplateSelection;
};

export function bundledTemplateSelection(downloadFailure: CliErrorProperties): TemplateSelection {
  const template = DEFAULT_TEMPLATE_KEY;
  const templateEntry = findCatalogTemplate(bundledTemplatesCatalog(), template);
  return { template, templateEntry, downloadFailure };
}

async function loadTemplateSelection(backendFramework?: OverlayName): Promise<TemplateSelection> {
  const { templates, downloadFailure } = await loadTemplatesCatalog();
  const template = DEFAULT_TEMPLATE_KEY;
  const templateEntry = findCatalogTemplate(templates, template);
  if (backendFramework) findCatalogOverlay(templateEntry, backendFramework);
  return { template, templateEntry, downloadFailure };
}

export async function loadCreateCatalog(params: {
  example?: string;
  backendFramework?: OverlayName;
  interactive: boolean;
  onRetry?: (info: RetryAttemptInfo) => void;
}): Promise<CreateCatalog> {
  const { example, backendFramework, interactive, onRetry } = params;

  rejectConflictingScaffoldSelectors({ example, backendFramework });

  let examplesError: unknown;
  const loadExamples = async (): Promise<ExampleProject[]> => {
    try {
      return await loadExamplesCatalog({ onRetry });
    } catch (err) {
      examplesError = err;
      return [];
    }
  };
  const showsPicker = interactive && !backendFramework;
  const [examples, selection] = await Promise.all([
    example || showsPicker ? loadExamples() : [],
    example ? undefined : loadTemplateSelection(backendFramework),
  ]);
  if (example && !examplesError) findExample(example, examples);
  return { examples, examplesError, selection };
}

export async function resolveProjectIdentity(
  requestedName: string | undefined,
  interactive: boolean,
  tel: CreateTelemetryClient,
): Promise<{ name: string; targetDir: string; dir: string }> {
  if (requestedName === "." || requestedName === "./") {
    return { ...resolveCurrentDirTarget(), dir: "." };
  }
  const target = await resolveNamedTarget(requestedName, interactive, tel);
  return { ...target, dir: target.name };
}

async function resolveNamedTarget(
  requestedName: string | undefined,
  interactive: boolean,
  tel: CreateTelemetryClient,
): Promise<{ name: string; targetDir: string }> {
  if (!requestedName && !interactive) {
    return resolveAvailableTarget(firstAvailableName(DEFAULT_PROJECT_NAME), interactive, tel);
  }
  const nameArgs = await resolveArgs(
    {
      name: requestedName
        ? { value: requestedName }
        : {
            prompt: { type: "input", message: "Project name?", default: DEFAULT_PROJECT_NAME },
            required: true,
          },
    },
    interactive,
  );
  return resolveAvailableTarget((nameArgs as { name: string }).name, interactive, tel);
}

const OPENUI_EXAMPLES_CHOICE = "openui-examples";
const GO_BACK_CHOICE = "__back__";
const EXAMPLE_CHOICE_PREFIX = "example:";

export async function resolveCreateSelection(params: {
  backendFramework?: OverlayName;
  example?: string;
  examples: ExampleProject[];
  overlays: CatalogOverlay[];
  interactive: boolean;
}): Promise<
  { kind: "overlay"; overlay: OverlayName } | { kind: "example"; example: ExampleProject }
> {
  const { backendFramework, example, examples, overlays, interactive } = params;
  if (example) return { kind: "example", example: findExample(example, examples) };
  if (backendFramework) return { kind: "overlay", overlay: backendFramework };
  if (!interactive) return { kind: "overlay", overlay: DEFAULT_BACKEND_FRAMEWORK };

  const featured = featuredExamples(examples);
  const { select, Separator } = await import("@inquirer/prompts");
  const prompt = async <T extends string>(
    stepName: string,
    message: string,
    choices: unknown[],
    pageSize: number,
  ) => {
    try {
      return (await select({
        message,
        choices: choices as never,
        pageSize,
        loop: false,
      })) as T;
    } catch (err) {
      if (isPromptCancelled(err)) {
        throw new CliCancelledError("args_resolution", 0, { step_name: stepName });
      }
      throw err;
    }
  };

  for (;;) {
    const starterChoices: unknown[] = overlays.map((overlay) => ({
      value: overlay.key,
      name: overlay.name,
      description: overlay.description,
    }));
    if (featured.length > 0) {
      starterChoices.push(new Separator());
      starterChoices.push(
        ...featured.map((example) => ({
          value: `${EXAMPLE_CHOICE_PREFIX}${example.name}`,
          name: example.label,
          description: example.description,
        })),
      );
    }
    if (examples.length > 0) {
      starterChoices.push({
        value: OPENUI_EXAMPLES_CHOICE,
        name: "More OpenUI Examples →",
        description: "Browse the complete OpenUI example catalog",
      });
    }

    const selected = await prompt<string>(
      "backend_framework",
      "Choose your backend framework",
      starterChoices,
      starterChoices.length,
    );
    if (selected.startsWith(EXAMPLE_CHOICE_PREFIX)) {
      return {
        kind: "example",
        example: findExample(selected.slice(EXAMPLE_CHOICE_PREFIX.length), examples),
      };
    }
    if (selected !== OPENUI_EXAMPLES_CHOICE) {
      return { kind: "overlay", overlay: selected as OverlayName };
    }

    const exampleSelected = await prompt<string>(
      "example",
      "Select an OpenUI example",
      [
        { value: GO_BACK_CHOICE, name: "← Back" },
        new Separator(),
        ...groupedExampleChoices(examples, Separator),
      ],
      10,
    );
    if (exampleSelected === GO_BACK_CHOICE) continue;
    return { kind: "example", example: findExample(exampleSelected, examples) };
  }
}

export function resolveImmediate(
  immediate: boolean | undefined,
  noInstall: boolean | undefined,
  interactive: boolean,
): {
  immediate: boolean;
  installDependencies: boolean;
  source: "flag" | "interactive_default" | "no_install" | "noninteractive_default";
} {
  if (noInstall) {
    return { immediate: false, installDependencies: false, source: "no_install" };
  }
  if (immediate !== undefined) {
    return {
      immediate,
      installDependencies: true,
      source: "flag",
    };
  }
  if (!interactive) {
    return {
      immediate: false,
      installDependencies: true,
      source: "noninteractive_default",
    };
  }
  return { immediate: true, installDependencies: true, source: "interactive_default" };
}
