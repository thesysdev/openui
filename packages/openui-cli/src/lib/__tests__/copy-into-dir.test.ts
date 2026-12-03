import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { copyIntoDir } from "../copy-into-dir";

const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

describe("copyIntoDir", () => {
  let root: string;
  let from: string;
  let to: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "openui-cli-copy-"));
    from = path.join(root, "from");
    to = path.join(root, "to");
    write(path.join(from, "package.json"), '{"name":"demo"}');
    write(path.join(from, "src", "index.ts"), "export {};\n");
    write(path.join(from, ".vscode", "extensions.json"), "{}");
    write(path.join(to, ".git", "HEAD"), "ref: refs/heads/main\n");
  });

  afterEach(() => {
    const locked = path.join(from, "src", "index.ts");
    if (fs.existsSync(locked)) fs.chmodSync(locked, 0o644);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("copies into a folder and keeps what was already there", () => {
    copyIntoDir(from, to, () => true);

    expect(fs.readFileSync(path.join(to, "src", "index.ts"), "utf8")).toBe("export {};\n");
    expect(fs.existsSync(path.join(to, ".vscode", "extensions.json"))).toBe(true);
    expect(fs.readFileSync(path.join(to, ".git", "HEAD"), "utf8")).toBe("ref: refs/heads/main\n");
  });

  it("refuses before writing anything when a file would be overwritten", () => {
    write(path.join(to, ".vscode", "extensions.json"), '{"mine":true}');

    expect(() => copyIntoDir(from, to, () => true)).toThrow(
      expect.objectContaining({
        errorCode: "TARGET_NOT_EMPTY",
        message: expect.stringContaining(path.join(".vscode", "extensions.json")),
      }),
    );
    expect(fs.readFileSync(path.join(to, ".vscode", "extensions.json"), "utf8")).toBe(
      '{"mine":true}',
    );
    expect(fs.readdirSync(to).sort()).toEqual([".git", ".vscode"]);
  });

  it("does not count files the filter skips as conflicts", () => {
    write(path.join(to, ".vscode", "extensions.json"), '{"mine":true}');

    copyIntoDir(from, to, (src) => src !== path.join(from, ".vscode"));

    expect(fs.existsSync(path.join(to, "package.json"))).toBe(true);
    expect(fs.readFileSync(path.join(to, ".vscode", "extensions.json"), "utf8")).toBe(
      '{"mine":true}',
    );
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "removes what it copied when the copy fails part way",
    () => {
      write(path.join(to, ".vscode", "settings.json"), "{}");
      fs.chmodSync(path.join(from, "src", "index.ts"), 0o000);

      expect(() => copyIntoDir(from, to, () => true)).toThrow();

      expect(fs.readdirSync(to).sort()).toEqual([".git", ".vscode"]);
      expect(fs.readdirSync(path.join(to, ".vscode"))).toEqual(["settings.json"]);
    },
  );
});
