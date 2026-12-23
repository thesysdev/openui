import { z } from "zod";
import { type BobClient, type BobPart } from "./bob";
import { putForgeAssets } from "./forge-store";

export const forgeItemInputSchema = z.object({
  name: z.string().min(1).max(60),
  script: z.string().min(1).max(4000),
});

export type ForgeItemInput = z.infer<typeof forgeItemInputSchema>;

export type ForgeResult = {
  id: string;
  name: string;
  script: string;
  pngUrl?: string;
  glbUrl?: string;
  stlUrl?: string;
  parts: BobPart[];
  warnings: string[];
  report: string;
  error?: string;
};

export async function forgeItem(bob: BobClient, input: ForgeItemInput): Promise<ForgeResult> {
  const id = crypto.randomUUID();
  const baseName = `item-${id}`;
  const { name, script } = input;

  const evalReport = await bob.eval({ script, baseName });
  if (!evalReport.ok) {
    return {
      id,
      name,
      script,
      parts: evalReport.parts,
      warnings: evalReport.warnings,
      report: evalReport.report,
      error: evalReport.error ?? "Bob could not evaluate the script.",
    };
  }

  const renderReport = await bob.render({ script, baseName });
  if (!renderReport.ok) {
    return {
      id,
      name,
      script,
      parts: evalReport.parts,
      warnings: evalReport.warnings,
      report: [evalReport.report, renderReport.report].filter(Boolean).join("\n"),
      error: renderReport.error ?? "Bob could not render the preview.",
    };
  }

  const png = await bob.read(baseName, "png");
  const glb = await bob.read(baseName, "glb");
  const stl = await bob.read(baseName, "stl");
  const missing = (
    [
      ["png", png],
      ["glb", glb],
      ["stl", stl],
    ] as const
  ).find(([, buf]) => buf === null);
  if (missing) {
    return {
      id,
      name,
      script,
      parts: evalReport.parts,
      warnings: evalReport.warnings,
      report: renderReport.report,
      error: `Bob did not write the ${missing[0].toUpperCase()} file.`,
    };
  }

  putForgeAssets(id, { png: png as Buffer, glb: glb as Buffer, stl: stl as Buffer });
  return {
    id,
    name,
    script,
    pngUrl: `/api/forge/${id}/model.png`,
    glbUrl: `/api/forge/${id}/model.glb`,
    stlUrl: `/api/forge/${id}/model.stl`,
    parts: evalReport.parts,
    warnings: evalReport.warnings,
    report: [evalReport.report, renderReport.report].filter(Boolean).join("\n"),
  };
}
