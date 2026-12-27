import { CreateError } from "../../../lib/errors";
import type { CreateAppOptions, OverlayName } from "./create-types";
import type { ExampleProject } from "./examples-catalog";
import { isDownloadError, offerBuiltInTemplate } from "./offer-template";
import {
  bundledTemplateSelection,
  DEFAULT_BACKEND_FRAMEWORK,
  resolveCreateSelection,
  type CreateCatalog,
  type TemplateSelection,
} from "./resolve";
import type { CreateTelemetryClient } from "./telemetry";

/**
 * The template to scaffold, or undefined when an example was created instead. An example that
 * can't be downloaded ends up here too, if the user accepts the template in its place.
 */
export async function selectTemplate(params: {
  catalog: CreateCatalog;
  options: CreateAppOptions;
  interactive: boolean;
  args: string[];
  dlxCmd: string;
  tel: CreateTelemetryClient;
  createExample: (example: ExampleProject) => Promise<void>;
}): Promise<(TemplateSelection & { backendFramework: OverlayName }) | undefined> {
  const { catalog, options, interactive, args, dlxCmd, tel, createExample } = params;
  const offer = (err: unknown, example?: string) =>
    offerBuiltInTemplate({ err, example, interactive, args, dlxCmd, tel });

  if (catalog.examplesError) {
    const failure = await offer(catalog.examplesError, options.example);
    const selection = catalog.selection ?? bundledTemplateSelection(failure);
    return { ...selection, backendFramework: DEFAULT_BACKEND_FRAMEWORK };
  }

  const selected = await resolveCreateSelection({
    backendFramework: options.backendFramework,
    example: options.example,
    examples: catalog.examples,
    overlays: catalog.selection?.templateEntry.overlays ?? [],
    interactive,
  });
  if (selected.kind === "example") {
    try {
      await createExample(selected.example);
      return undefined;
    } catch (err) {
      if (!isDownloadError(err)) throw err;
      const failure = await offer(err, selected.example.name);
      return {
        ...bundledTemplateSelection(failure),
        backendFramework: DEFAULT_BACKEND_FRAMEWORK,
      };
    }
  }

  if (!catalog.selection) {
    throw new CreateError(
      "args_resolution",
      "The OpenUI Cloud template is missing from the template catalog.",
      "network",
      "TEMPLATE_NOT_FOUND",
    );
  }
  return { ...catalog.selection, backendFramework: selected.overlay };
}
