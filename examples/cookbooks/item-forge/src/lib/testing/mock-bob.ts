import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type BobClient, parseEvalReport, parseRenderReport } from "../bob";

export type MockBobOptions = {
  eval?: BobClient["eval"];
  render?: BobClient["render"];
  files?: Partial<Record<"png" | "glb" | "stl", Buffer | null>>;
};

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "__fixtures__");
const evalOkFixture = readFileSync(join(fixturesDir, "eval-ok.txt"), "utf8");
const renderOkFixture = readFileSync(join(fixturesDir, "render-ok.txt"), "utf8");

export function createMockBob(options: MockBobOptions = {}): BobClient {
  const evalFn: BobClient["eval"] = options.eval ?? (async () => parseEvalReport(evalOkFixture));
  const renderFn: BobClient["render"] =
    options.render ?? (async () => parseRenderReport(renderOkFixture));
  const files = options.files ?? {};

  return {
    eval: evalFn,
    render: renderFn,
    async read(_baseName, ext) {
      if (Object.prototype.hasOwnProperty.call(files, ext)) {
        return files[ext] as Buffer | null;
      }
      return Buffer.from(`mock-${ext}`);
    },
  };
}
