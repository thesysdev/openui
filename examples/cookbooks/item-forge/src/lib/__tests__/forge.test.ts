import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { parseEvalReport, parseRenderReport } from "../bob";
import { forgeItem } from "../forge-item";
import { getForgeAsset, putForgeAssets } from "../forge-store";
import { createMockBob } from "../testing/mock-bob";
import { GET } from "../../app/api/forge/[id]/[file]/route";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "__fixtures__");
const fixture = (name: string) => readFileSync(join(fixturesDir, `${name}.txt`), "utf8");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("putForgeAssets / getForgeAsset", () => {
  it("stores and retrieves assets by file name", () => {
    const id = crypto.randomUUID();
    const assets = {
      png: Buffer.from("png-bytes"),
      glb: Buffer.from("glb-bytes"),
      stl: Buffer.from("stl-bytes"),
    };
    putForgeAssets(id, assets);
    expect(getForgeAsset(id, "model.png")).toEqual(assets.png);
    expect(getForgeAsset(id, "model.glb")).toEqual(assets.glb);
    expect(getForgeAsset(id, "model.stl")).toEqual(assets.stl);
    expect(getForgeAsset(id, "model.stl")).toBe(assets.stl);
  });

  it("returns null for unknown ids", () => {
    expect(getForgeAsset(crypto.randomUUID(), "model.png")).toBeNull();
  });

  it("evicts the least recently used entry beyond 20 puts", () => {
    for (let i = 0; i <= 20; i++) {
      const b = Buffer.from(`png-${i}`);
      putForgeAssets(`a${i}`, { png: b, glb: b, stl: b });
    }
    expect(getForgeAsset("a0", "model.png")).toBeNull();
    expect(getForgeAsset("a20", "model.png")).not.toBeNull();
  });

  it("keeps a re-put entry fresh across overflow", () => {
    for (let i = 0; i < 20; i++) {
      const b = Buffer.from(`png-${i}`);
      putForgeAssets(`b${i}`, { png: b, glb: b, stl: b });
    }
    const fresh = Buffer.from("fresh-b1");
    putForgeAssets("b1", { png: fresh, glb: fresh, stl: fresh });
    const overflow = Buffer.from("overflow");
    putForgeAssets("b20", { png: overflow, glb: overflow, stl: overflow });
    expect(getForgeAsset("b0", "model.png")).toBeNull();
    expect(getForgeAsset("b1", "model.png")).toEqual(fresh);
    expect(getForgeAsset("b20", "model.png")).toEqual(overflow);
  });
});

describe("forgeItem", () => {
  it("returns URLs, parts and stores assets on success", async () => {
    const calls: { baseName: string; script?: string }[] = [];
    const base = createMockBob();
    const bob = {
      ...base,
      async eval(input: { script: string; baseName: string }) {
        calls.push({ baseName: input.baseName });
        return base.eval(input);
      },
      async render(input: { script: string; baseName: string }) {
        calls.push({ baseName: input.baseName, script: input.script });
        return base.render(input);
      },
    };

    const result = await forgeItem(bob, { name: "Crystal", script: "crystal()" });

    expect(result.id).toMatch(UUID_RE);
    expect(result.name).toBe("Crystal");
    expect(result.script).toBe("crystal()");
    expect(result.pngUrl).toBe(`/api/forge/${result.id}/model.png`);
    expect(result.glbUrl).toBe(`/api/forge/${result.id}/model.glb`);
    expect(result.stlUrl).toBe(`/api/forge/${result.id}/model.stl`);
    expect(result.parts).toHaveLength(1);
    expect(result.parts[0].name).toBe("crystal");
    expect(result.warnings).toEqual([]);
    expect(result.error).toBeUndefined();
    expect(getForgeAsset(result.id, "model.glb")).toEqual(Buffer.from("mock-glb"));

    expect(calls).toHaveLength(2);
    const expectedBase = `item-${result.id}`;
    expect(calls[0].baseName).toBe(expectedBase);
    expect(calls[1].baseName).toBe(expectedBase);
    expect(calls[1].script).toBe("crystal()");
  });

  it("returns the eval error without rendering and stores nothing", async () => {
    const renderSpy = vi.fn(async () => parseRenderReport(fixture("render-ok")));
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-error")),
      render: renderSpy,
    });

    const result = await forgeItem(bob, { name: "Bad", script: "nope()" });

    expect(result.error).toContain("unknown function 'nope'");
    expect(result.pngUrl).toBeUndefined();
    expect(result.glbUrl).toBeUndefined();
    expect(result.stlUrl).toBeUndefined();
    expect(result.parts).toEqual([]);
    expect(getForgeAsset(result.id, "model.png")).toBeNull();
    expect(renderSpy).not.toHaveBeenCalled();
  });

  it("propagates eval warnings and still returns asset URLs", async () => {
    const bob = createMockBob({
      eval: async () => parseEvalReport(fixture("eval-warning")),
    });

    const result = await forgeItem(bob, { name: "Empty", script: "cut()" });

    expect(result.error).toBeUndefined();
    expect(result.warnings).toEqual(['part "a" is empty: its cut or intersect left nothing']);
    expect(result.parts[0].faces).toBe(0);
    expect(result.pngUrl).toBe(`/api/forge/${result.id}/model.png`);
    expect(result.glbUrl).toBe(`/api/forge/${result.id}/model.glb`);
    expect(result.stlUrl).toBe(`/api/forge/${result.id}/model.stl`);
    expect(getForgeAsset(result.id, "model.png")).not.toBeNull();
  });

  it("returns the render error with eval parts preserved and stores nothing", async () => {
    const bob = createMockBob({
      render: async () => parseRenderReport(fixture("render-error")),
    });

    const result = await forgeItem(bob, { name: "Mug", script: "mug()" });

    expect(result.error).toContain("unexpected 'mug'");
    expect(result.pngUrl).toBeUndefined();
    expect(result.glbUrl).toBeUndefined();
    expect(result.stlUrl).toBeUndefined();
    expect(result.parts).toHaveLength(1);
    expect(result.parts[0].name).toBe("crystal");
    expect(getForgeAsset(result.id, "model.png")).toBeNull();
  });

  it("reports a missing file and stores nothing", async () => {
    const bob = createMockBob({ files: { stl: null } });

    const result = await forgeItem(bob, { name: "NoSTL", script: "crystal()" });

    expect(result.error).toContain("STL");
    expect(result.pngUrl).toBeUndefined();
    expect(result.glbUrl).toBeUndefined();
    expect(result.stlUrl).toBeUndefined();
    expect(result.parts).toHaveLength(1);
    expect(getForgeAsset(result.id, "model.png")).toBeNull();
  });

  it("lets eval transport rejections propagate", async () => {
    const bob = createMockBob({
      eval: async () => {
        throw new Error("connect ECONNREFUSED");
      },
    });

    await expect(forgeItem(bob, { name: "Down", script: "crystal()" })).rejects.toThrow(
      "connect ECONNREFUSED",
    );
  });
});

describe("GET /api/forge/[id]/[file]", () => {
  async function store(): Promise<{ id: string; png: Buffer; glb: Buffer; stl: Buffer }> {
    const id = crypto.randomUUID();
    const png = Buffer.from("real-png-bytes");
    const glb = Buffer.from("real-glb-bytes");
    const stl = Buffer.from("real-stl-bytes");
    putForgeAssets(id, { png, glb, stl });
    return { id, png, glb, stl };
  }

  function get(id: string, file: string): Promise<Response> {
    return GET(new Request(`http://localhost/api/forge/${id}/${file}`), {
      params: Promise.resolve({ id, file }),
    });
  }

  it("serves model.png with image/png, private cache and exact bytes", async () => {
    const { id, png } = await store();
    const res = await get(id, "model.png");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(png);
  });

  it("serves model.glb with model/gltf-binary", async () => {
    const { id, glb } = await store();
    const res = await get(id, "model.glb");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/gltf-binary");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(glb);
  });

  it("serves model.stl with model/stl", async () => {
    const { id, stl } = await store();
    const res = await get(id, "model.stl");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("model/stl");
    expect(Buffer.from(await res.arrayBuffer())).toEqual(stl);
  });

  it("returns 404 for an unknown id", async () => {
    const res = await get(crypto.randomUUID(), "model.png");
    expect(res.status).toBe(404);
  });

  it("returns 404 for an unsupported file name", async () => {
    const { id } = await store();
    const res = await get(id, "model.obj");
    expect(res.status).toBe(404);
  });

  it("returns 404 for a non-UUID id without reading the store", async () => {
    const { id } = await store();
    const res = await get("../x", "model.png");
    expect(res.status).toBe(404);
    expect(getForgeAsset(id, "model.png")).not.toBeNull();
  });
});
