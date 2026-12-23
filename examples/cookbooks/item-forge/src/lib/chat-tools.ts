import { tool } from "ai";
import type { BobClient } from "./bob";
import { forgeItem, forgeItemInputSchema } from "./forge-item";

export const FORGE_TOOL_DESCRIPTION =
  "Forge or edit a 3D game prop with Bob. Pass a complete Bob-Pipe script in metres, Z up. Bob checks every part (faces, watertight, pieces, genus, volume, bounding box), warns about leaks and stray pieces, exports GLB and STL and renders a preview PNG. Read the returned report and call again with a fixed script when it reports an error, a warning, or a part that is not watertight or has more than one piece.";

export function createForgeTools(bob: BobClient) {
  return {
    forge_item: tool({
      description: FORGE_TOOL_DESCRIPTION,
      inputSchema: forgeItemInputSchema,
      execute: (input) => forgeItem(bob, input),
    }),
  };
}
