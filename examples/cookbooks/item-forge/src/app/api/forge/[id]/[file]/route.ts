import { getForgeAsset, type ForgeAssetFile } from "../../../../../lib/forge-store";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const FILE_TYPES: Record<string, string> = {
  "model.png": "image/png",
  "model.glb": "model/gltf-binary",
  "model.stl": "model/stl",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; file: string }> },
): Promise<Response> {
  const { id, file } = await context.params;
  if (!UUID_RE.test(id) || !Object.prototype.hasOwnProperty.call(FILE_TYPES, file)) {
    return new Response("Not found", { status: 404 });
  }
  const asset = getForgeAsset(id, file as ForgeAssetFile);
  if (!asset) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(asset), {
    headers: {
      "Content-Type": FILE_TYPES[file],
      "Cache-Control": "private, max-age=3600",
    },
  });
}
