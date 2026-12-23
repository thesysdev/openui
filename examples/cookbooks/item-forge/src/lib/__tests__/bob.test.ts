import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isForgeSolid, parseEvalReport, parseRenderReport } from "../bob";
import { createMockBob } from "../testing/mock-bob";

const fixturesDir = join(dirname(fileURLToPath(import.meta.url)), "..", "__fixtures__");
const fixture = (name: string) => readFileSync(join(fixturesDir, `${name}.txt`), "utf8");

describe("parseEvalReport", () => {
  it("parses a single ok part and ignores wrote lines", () => {
    const raw = fixture("eval-ok");
    expect(parseEvalReport(raw)).toEqual({
      ok: true,
      parts: [
        {
          name: "crystal",
          faces: 80,
          watertight: true,
          volume: 0.2824,
          bbox: "[-0.35,-0.35,-0.63]..[0.35,0.35,0.63]",
        },
      ],
      warnings: [],
      report: raw,
    });
  });

  it("parses multiple parts", () => {
    const parsed = parseEvalReport(fixture("eval-multi"));
    expect(parsed.ok).toBe(true);
    expect(parsed.parts.map((p) => p.name)).toEqual(["crystal", "base"]);
    expect(parsed.parts[1].genus).toBeUndefined();
    expect(parsed.parts[1].pieces).toBeUndefined();
  });

  it("parses pieces, open parts, and warnings", () => {
    expect(parseEvalReport(fixture("eval-pieces")).parts[0].pieces).toBe(2);
    expect(parseEvalReport(fixture("eval-open")).parts[0].watertight).toBe(false);
    const warned = parseEvalReport(fixture("eval-warning"));
    expect(warned.warnings).toEqual(['part "a" is empty: its cut or intersect left nothing']);
    expect(warned.parts[0].faces).toBe(0);
    expect(warned.parts[0].pieces).toBe(0);
  });

  it("parses error lines", () => {
    const parsed = parseEvalReport(fixture("eval-error"));
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe("line 1 col 27: unknown function 'nope' (see `bob spec`)");
    expect(parsed.parts).toEqual([]);
  });

  it("treats empty text as an ok empty report", () => {
    expect(parseEvalReport("")).toEqual({
      ok: true,
      parts: [],
      warnings: [],
      report: "",
    });
  });
});

describe("parseRenderReport", () => {
  it("parses ok render output", () => {
    const parsed = parseRenderReport(fixture("render-ok"));
    expect(parsed.ok).toBe(true);
    expect(parsed.wrotePath).toBe("/work/item-test.png");
  });

  it("parses render error JSON", () => {
    const parsed = parseRenderReport(fixture("render-error"));
    expect(parsed.ok).toBe(false);
    expect(parsed.error).toBe("line 1 col 5: unexpected 'mug'");
  });
});

describe("isForgeSolid", () => {
  it("is true for a single solid part and multi solid parts", () => {
    expect(isForgeSolid(parseEvalReport(fixture("eval-ok")).parts)).toBe(true);
    expect(isForgeSolid(parseEvalReport(fixture("eval-multi")).parts)).toBe(true);
  });

  it("is false for multipart pieces, open, warning, and empty", () => {
    expect(isForgeSolid(parseEvalReport(fixture("eval-pieces")).parts)).toBe(false);
    expect(isForgeSolid(parseEvalReport(fixture("eval-open")).parts)).toBe(false);
    expect(isForgeSolid(parseEvalReport(fixture("eval-warning")).parts)).toBe(false);
    expect(isForgeSolid([])).toBe(false);
  });
});

describe("createMockBob", () => {
  it("returns the eval-ok report by default and mock png bytes", async () => {
    const bob = createMockBob();
    const report = await bob.eval({ script: "x", baseName: "item-test" });
    expect(report).toEqual(parseEvalReport(fixture("eval-ok")));
    expect(await bob.read("item-test", "png")).toEqual(Buffer.from("mock-png"));
  });

  it("honors files overrides including null", async () => {
    const bob = createMockBob({ files: { png: null } });
    expect(await bob.read("item-test", "png")).toBeNull();
  });
});
