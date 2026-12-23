export type ForgeAssetFile = "model.png" | "model.glb" | "model.stl";

type ForgeAssets = { png: Buffer; glb: Buffer; stl: Buffer };

const KEY = "__openuiItemForgeAssets";
const MAX_ENTRIES = 20;

const FILE_TO_KEY: Record<ForgeAssetFile, keyof ForgeAssets> = {
  "model.png": "png",
  "model.glb": "glb",
  "model.stl": "stl",
};

function store(): Map<string, ForgeAssets> {
  const g = globalThis as unknown as Record<string, Map<string, ForgeAssets> | undefined>;
  if (!g[KEY]) g[KEY] = new Map<string, ForgeAssets>();
  return g[KEY] as Map<string, ForgeAssets>;
}

export function putForgeAssets(id: string, assets: ForgeAssets): void {
  const map = store();
  map.delete(id);
  map.set(id, assets);
  while (map.size > MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

export function getForgeAsset(id: string, file: ForgeAssetFile): Buffer | null {
  const assets = store().get(id);
  if (!assets) return null;
  return assets[FILE_TO_KEY[file]] ?? null;
}
