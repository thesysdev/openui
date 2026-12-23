import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export type BobPart = {
  name: string;
  faces: number;
  watertight: boolean;
  pieces?: number;
  genus?: number;
  volume?: number;
  bbox?: string;
};

export type BobEvalReport = {
  ok: boolean;
  parts: BobPart[];
  warnings: string[];
  error?: string;
  report: string; // raw Bob text
};

export type BobRenderReport = { ok: boolean; wrotePath?: string; error?: string; report: string };

export interface BobClient {
  eval(input: { script: string; baseName: string }): Promise<BobEvalReport>;
  render(input: { script: string; baseName: string }): Promise<BobRenderReport>;
  read(baseName: string, ext: "png" | "glb" | "stl"): Promise<Buffer | null>;
}

export const BOB_MCP_URL = process.env.BOB_MCP_URL || "http://127.0.0.1:35014/mcp";
export const BOB_OUT_DIR = process.env.BOB_OUT_DIR || "/data/stage-bob";

const PART_LINE =
  /^- (.+): F=(\d+) WT=(ok|NO)(?: pieces=(\d+))?(?: g=(-?\d+))?(?: vol=(-?[\d.eE+-]+))?(?: bbox=(\[.*?\]\.\.\[.*?\]))?\s*$/;

export function parseEvalReport(text: string): BobEvalReport {
  const parts: BobPart[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (line.startsWith("error:")) {
      errors.push(line.slice("error:".length).trimStart());
      continue;
    }
    if (line.startsWith("warning:")) {
      warnings.push(line.slice("warning:".length).trimStart());
      continue;
    }
    const match = PART_LINE.exec(line);
    if (match) {
      const [, name, faces, watertight, pieces, genus, volume, bbox] = match;
      const part: BobPart = {
        name,
        faces: Number(faces),
        watertight: watertight === "ok",
      };
      if (pieces !== undefined) part.pieces = Number(pieces);
      if (genus !== undefined) part.genus = Number(genus);
      if (volume !== undefined) part.volume = Number(volume);
      if (bbox !== undefined) part.bbox = bbox;
      parts.push(part);
      continue;
    }
    // Lines that match no pattern (`wrote:`, free text) are kept in `report` only.
  }

  const report: BobEvalReport = { ok: errors.length === 0, parts, warnings, report: text };
  if (errors.length > 0) report.error = errors.join("\n");
  return report;
}

export function parseRenderReport(text: string): BobRenderReport {
  const lines = text.split(/\r?\n/);
  let jsonLineIndex = -1;
  let parsed: Record<string, unknown> | null = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line.startsWith("{")) continue;
    try {
      const value = JSON.parse(line);
      if (value && typeof value === "object" && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
        jsonLineIndex = i;
        break;
      }
    } catch {
      // not JSON; keep scanning upward
    }
  }

  let wrotePath: string | undefined;
  for (let i = jsonLineIndex === -1 ? lines.length - 1 : jsonLineIndex - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("wrote: ")) {
      wrotePath = line.slice("wrote: ".length).trim();
      break;
    }
  }

  if (!parsed) {
    const report: BobRenderReport = { ok: true, report: text };
    if (wrotePath !== undefined) report.wrotePath = wrotePath;
    return report;
  }

  const report: BobRenderReport = { ok: parsed.ok !== false, report: text };
  if (wrotePath !== undefined) report.wrotePath = wrotePath;
  if (typeof parsed.error === "string") report.error = parsed.error;
  return report;
}

export function isForgeSolid(parts: BobPart[]): boolean {
  return (
    parts.length > 0 &&
    parts.every((p) => p.watertight && (p.pieces ?? 1) === 1 && p.faces > 0)
  );
}

function joinTextContent(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (c): c is { type: "text"; text: string } =>
        !!c && typeof c === "object" && (c as { type?: unknown }).type === "text" &&
        typeof (c as { text?: unknown }).text === "string",
    )
    .map((c) => c.text)
    .join("\n");
}

export function createMcpBob(options: { url?: string; outDir?: string } = {}): BobClient {
  const url = options.url ?? BOB_MCP_URL;
  const outDir = options.outDir ?? BOB_OUT_DIR;

  async function callTool(
    name: string,
    args: Record<string, unknown>,
    timeout: number,
  ): Promise<{ text: string; isError: boolean }> {
    const client = new Client({ name: "openui-item-forge", version: "0.1.0" });
    const transport = new StreamableHTTPClientTransport(new URL(url));
    await client.connect(transport);
    try {
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout });
      const text = joinTextContent((result as { content?: unknown }).content);
      return { text, isError: result.isError === true };
    } finally {
      await client.close();
    }
  }

  return {
    async eval({ script, baseName }) {
      const { text, isError } = await callTool(
        "eval",
        {
          script,
          out: [`${baseName}.glb`, `${baseName}.stl`],
          scene: true,
        },
        120_000,
      );
      const parsed = parseEvalReport(text);
      if (isError) return { ...parsed, ok: false, error: parsed.error ?? text.trim() };
      return parsed;
    },

    async render({ script, baseName }) {
      const { text, isError } = await callTool(
        "render",
        { script, out: `${baseName}.png`, preview: true, show: 0 },
        900_000,
      );
      const parsed = parseRenderReport(text);
      if (isError) return { ...parsed, ok: false, error: parsed.error ?? text.trim() };
      return parsed;
    },

    async read(baseName, ext) {
      try {
        return await readFile(join(outDir, `${baseName}.${ext}`));
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw err;
      }
    },
  };
}
