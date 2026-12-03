import * as fs from "node:fs";
import * as path from "node:path";

import { CreateError } from "./errors";

type Entry = { rel: string; isDir: boolean };

function listEntries(from: string, filter: (src: string) => boolean): Entry[] {
  const entries: Entry[] = [];
  const visit = (dir: string) => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const src = path.join(dir, dirent.name);
      if (!filter(src)) continue;
      const isDir = dirent.isDirectory();
      entries.push({ rel: path.relative(from, src), isDir });
      if (isDir) visit(src);
    }
  };
  visit(from);
  return entries;
}

/**
 * Copies `from` into `to` without touching anything already in `to`.
 * Throws before writing when a file would be overwritten, and removes what it
 * wrote when the copy fails part way.
 */
export function copyIntoDir(from: string, to: string, filter: (src: string) => boolean): void {
  const entries = listEntries(from, filter);
  const conflicts = entries
    .filter(({ rel, isDir }) => {
      const dest = path.join(to, rel);
      return fs.existsSync(dest) && !(isDir && fs.statSync(dest).isDirectory());
    })
    .map(({ rel }) => rel);
  if (conflicts.length > 0) {
    const listed = conflicts.slice(0, 5).join(", ") + (conflicts.length > 5 ? ", …" : "");
    throw new CreateError(
      "scaffold",
      `${to} already has files the project would overwrite (${listed}). Move them away, or create the project in an empty folder.`,
      "filesystem",
      "TARGET_NOT_EMPTY",
    );
  }

  // The topmost paths this copy adds: removing them undoes it.
  const created = fs.existsSync(to)
    ? entries
        .map(({ rel }) => path.join(to, rel))
        .filter((dest) => !fs.existsSync(dest) && fs.existsSync(path.dirname(dest)))
    : [to];
  try {
    fs.mkdirSync(to, { recursive: true });
    fs.cpSync(from, to, { recursive: true, filter });
  } catch (error) {
    for (const dest of created) fs.rmSync(dest, { recursive: true, force: true });
    throw error;
  }
}
