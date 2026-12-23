/** What the React library did, as `pnpm run record` wrote it. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Answer } from "./calls";
import type { Step } from "./page";

export interface Header {
  library: string;
  icu: string;
  clock: number;
}
interface Drawn {
  name: string;
  source: string;
  page: string;
}
interface Pages {
  classes: string[];
}
export interface References {
  spec: Record<string, unknown>;
  functions: {
    header: Header;
    zones: string[];
    seed: number;
    cases: (Answer & { zone?: string })[];
  };
  markdown: Pages & { header: Header; cases: { label: string; source: string; page: string }[] };
  theme: {
    header: Header;
    light: Record<string, string>;
    dark: Record<string, string>;
    helpers: Record<string, { input: unknown; output: unknown }[]>;
    providers: Record<string, { page: string; styles: string[] }>;
    defaults: string;
  };
  styles: { header: Header; order: string[] };
  icons: { header: Header; cases: { name: string; class: string; drawing: string }[] };
  programs: Pages & {
    header: Header;
    cases: (Drawn & { group: "example" | "generated"; errors: string[] })[];
  };
  streaming: Pages & { header: Header; cases: { name: string; steps: string[]; page: string }[] };
  forms: {
    header: Header;
    cases: {
      name: string;
      source: string;
      streaming: boolean;
      steps: (Step | { wait: number } | { program: string; streaming?: boolean })[];
      after: { fields: string[]; events: unknown[] }[];
    }[];
  };
  interactions: {
    header: Header;
    cases: (Pick<Drawn, "name" | "source"> & {
      clipboard: boolean;
      layout: boolean;
      steps: (Step | { wait: number })[];
      after: { page: string; events: unknown[] }[];
    })[];
  };
}

const read = (file: string) =>
  readFileSync(join(import.meta.dirname, "../../../reference", file), "utf8");

export const reference = <K extends keyof References>(name: K): References[K] => {
  const content = JSON.parse(read(`${name}.json`)) as References[K];
  // Class lists are stored once, and pages refer to them by number.
  if ("classes" in content)
    for (const item of content.cases as { page: string }[])
      item.page = item.page.replace(
        / class=(\d+)/g,
        (_, at) => ` class="${(content as Pages).classes[Number(at)]}"`,
      );
  return content;
};

export const referencePrompt = () => read("prompt.txt");

/** Dates and number formats come from Node's own data, which another Node may have changed. */
export const recordedWith = (header: Header) =>
  header.icu === process.versions.icu
    ? ""
    : `Recorded with ICU ${header.icu}, and this Node has ${process.versions.icu}: use the Node version of the repository's CI.`;
