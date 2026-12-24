import type { ArtifactStorage } from "../adapters/types";

/**
 * Stops an artifact's build. A new artifact is deleted; one being edited keeps its saved version.
 * Resolves with whether it was deleted.
 *
 * @category Functions
 */
export async function stopArtifactBuild(storage: ArtifactStorage, id: string): Promise<boolean> {
  const { content } = await storage.get(id);
  if (content) {
    // Saving over a build stops it.
    await storage.update({ id, content });
    return false;
  }
  if (!storage.delete) throw new Error("This storage can't delete artifacts.");
  await storage.delete(id);
  return true;
}
