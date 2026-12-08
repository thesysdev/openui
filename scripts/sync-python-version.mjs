// Each Python SDK (a package with a pyproject.toml) has a private package.json so changesets
// versions it (packages/py-server is in a fixed group with @openuidev/server). changesets can't
// edit TOML, so after `changeset version` this copies that version into the package's
// pyproject.toml and uv.lock.
//
// Usage: node scripts/sync-python-version.mjs [--check]
//   --check  changes nothing; exits 1 when pyproject.toml or uv.lock differs from package.json.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
const PYTHON = readdirSync(new URL("packages", root))
  .map((dir) => `packages/${dir}`)
  .filter((dir) =>
    ["pyproject.toml", "package.json"].every((file) => existsSync(new URL(`${dir}/${file}`, root))),
  );

// npm prereleases as PEP 440: 1.2.0-beta.1 → 1.2.0b1.
function pep440(version) {
  const match = version.match(/^(\d+\.\d+\.\d+)(?:-(alpha|beta|rc)\.(\d+))?$/);
  if (!match) throw new Error(`Can't express ${version} as a Python version`);
  const [, release, pre, number] = match;
  return pre ? `${release}${{ alpha: "a", beta: "b", rc: "rc" }[pre]}${number}` : release;
}

const read = (path) => readFileSync(new URL(path, root), "utf8");
const check = process.argv.includes("--check");
let mismatched = false;

for (const dir of PYTHON) {
  const { version } = JSON.parse(read(`${dir}/package.json`));
  const expected = pep440(version);
  const pyproject = `${dir}/pyproject.toml`;
  const lock = `${dir}/uv.lock`;
  const pyName = read(pyproject).match(/^name = "([^"]+)"$/m)?.[1];
  const files = [
    // The first `version =` is [project]'s: it comes right after `name`.
    [pyproject, /^(version = ")([^"]+)(")/m],
    // uv.lock records the project's own version too.
    [lock, new RegExp(`(\\[\\[package\\]\\]\\nname = "${pyName}"\\nversion = ")([^"]+)(")`)],
  ];
  for (const [path, pattern] of files) {
    const text = read(path);
    const current = text.match(pattern)?.[2];
    if (current === undefined) throw new Error(`No version found in ${path}`);
    if (current === expected) continue;
    if (check) {
      console.error(
        `${path} is ${current}, but ${dir}/package.json is ${version}. ` +
          "Bump versions with a changeset, then `pnpm run version:ci`.",
      );
      mismatched = true;
    } else {
      writeFileSync(new URL(path, root), text.replace(pattern, `$1${expected}$3`));
      console.log(`${path}: ${current} → ${expected}`);
    }
  }
}
process.exit(mismatched ? 1 : 0);
