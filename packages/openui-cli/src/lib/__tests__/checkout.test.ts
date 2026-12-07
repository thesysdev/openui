import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { resolveCurrentDirTarget } from "../../commands/create/lib/target-dir";
import { checkoutSource } from "../checkout";

describe("checkoutSource", () => {
  const originalCwd = process.cwd();
  const originalDebug = process.env["OPENUI_DEBUG"];
  const originalSourceDir = process.env["OPENUI_SOURCE_DIR"];
  let work: string;
  let source: string;

  beforeEach(() => {
    work = fs.mkdtempSync(path.join(os.tmpdir(), "openui-cli-work-"));
    source = fs.mkdtempSync(path.join(os.tmpdir(), "openui-cli-source-"));
    fs.mkdirSync(path.join(source, "examples", "demo"), { recursive: true });
    fs.writeFileSync(path.join(source, "examples", "demo", "package.json"), '{"name":"demo"}');
    process.env["OPENUI_DEBUG"] = "1";
    process.env["OPENUI_SOURCE_DIR"] = source;
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(source, { recursive: true, force: true });
    for (const [key, value] of [
      ["OPENUI_DEBUG", originalDebug],
      ["OPENUI_SOURCE_DIR", originalSourceDir],
    ] as const) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it("keeps the folders `create .` allows when checking out into the current folder", async () => {
    fs.mkdirSync(path.join(work, ".git"));
    fs.writeFileSync(path.join(work, ".git", "HEAD"), "ref: refs/heads/main\n");
    fs.mkdirSync(path.join(work, ".vscode"));
    fs.writeFileSync(path.join(work, ".vscode", "settings.json"), "{}");
    process.chdir(work);

    const { targetDir } = resolveCurrentDirTarget();
    await checkoutSource("examples/demo", { dest: targetDir });

    expect(fs.existsSync(path.join(targetDir, "package.json"))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, ".git", "HEAD"))).toBe(true);
    expect(fs.existsSync(path.join(targetDir, ".vscode", "settings.json"))).toBe(true);
  });

  it("stops before copying when the example ships a file already in an allowed folder", async () => {
    fs.mkdirSync(path.join(source, "examples", "demo", ".vscode"));
    fs.writeFileSync(path.join(source, "examples", "demo", ".vscode", "settings.json"), "{}");
    fs.mkdirSync(path.join(work, ".vscode"));
    fs.writeFileSync(path.join(work, ".vscode", "settings.json"), '{"mine":true}');
    process.chdir(work);

    const { targetDir } = resolveCurrentDirTarget();
    await expect(checkoutSource("examples/demo", { dest: targetDir })).rejects.toMatchObject({
      errorCode: "TARGET_NOT_EMPTY",
    });

    expect(fs.readFileSync(path.join(targetDir, ".vscode", "settings.json"), "utf8")).toBe(
      '{"mine":true}',
    );
    expect(fs.existsSync(path.join(targetDir, "package.json"))).toBe(false);
  });

  it("stops `create .` before checkout when the current folder has files an example could overwrite", () => {
    fs.writeFileSync(path.join(work, "README.md"), "# mine\n");
    fs.writeFileSync(path.join(work, "tsconfig.json"), "{}");
    process.chdir(work);

    expect(() => resolveCurrentDirTarget()).toThrow(
      expect.objectContaining({ errorCode: "TARGET_NOT_EMPTY" }),
    );
  });

  it("creates a destination folder that does not exist yet", async () => {
    const dest = path.join(work, "nested", "app");

    await checkoutSource("examples/demo", { dest });

    expect(fs.readdirSync(dest)).toEqual(["package.json"]);
  });
});
