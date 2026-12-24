import type { ArtifactStorage } from "../adapters/types";
import { streamsOf } from "./artifactStream";

/** Stops the build on the server. Resolves with whether the artifact was deleted. */
async function stopBuild(storage: ArtifactStorage, id: string): Promise<boolean> {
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

/**
 * Stops an artifact's build. A new artifact is deleted; one being edited goes back to its saved
 * version, also on screen. Resolves with whether it was deleted.
 *
 * @category Functions
 */
export async function stopArtifactBuild(storage: ArtifactStorage, id: string): Promise<boolean> {
  const streams = streamsOf(storage);
  streams?.pause(id);
  try {
    const deleted = await stopBuild(storage, id);
    streams?.rollBack(id, deleted);
    return deleted;
  } catch (error) {
    streams?.resume(id);
    throw error;
  }
}
