import { parseCodeBlockAttributes } from "fumadocs-core/mdx-plugins/codeblock-utils";

// Fence languages the language picker switches between, and what it calls them.
const LANGUAGES: Record<string, string> = {
  ts: "TypeScript",
  tsx: "TypeScript",
  typescript: "TypeScript",
  py: "Python",
  python: "Python",
};

type Node = {
  type: string;
  lang?: string | null;
  meta?: string | null;
  children?: Node[];
  [key: string]: unknown;
};

type File = { fail(reason: string, place?: unknown): never };

const tabOf = (node: Node) =>
  node.type === "code" && node.meta
    ? parseCodeBlockAttributes(node.meta, ["tab"]).attributes.tab
    : undefined;

const jsx = (name: string, attributes: Record<string, string>, children: Node[]): Node => ({
  type: "mdxJsxFlowElement",
  name,
  attributes: Object.entries(attributes).map(([key, value]) => ({
    type: "mdxJsxAttribute",
    name: key,
    value,
  })),
  children,
});

/**
 * A run of `tab="…"` code fences with both TypeScript and Python becomes one <LanguageCodeTabs>:
 * the same tabs, plus a language picker. Give a Python fence the same `tab` name as its
 * TypeScript twin. Runs in one language are left to Fumadocs' own code tabs.
 */
export function remarkLanguageCodeTabs() {
  return (tree: Node, file: File) => transform(tree, file);
}

function transform(parent: Node, file: File) {
  const children = parent.children ?? [];
  let i = 0;
  while (i < children.length) {
    let end = i;
    while (end < children.length && tabOf(children[end])) end++;
    if (end === i) {
      transform(children[i], file);
      i++;
      continue;
    }

    const run = children.slice(i, end);
    const languages = new Set(run.map((code) => LANGUAGES[code.lang ?? ""]).filter(Boolean));
    if (languages.size > 1) {
      children.splice(i, run.length, languageTabs(run, file));
      i++;
    } else {
      i = end;
    }
  }
}

function languageTabs(run: Node[], file: File): Node {
  const group = parseCodeBlockAttributes(run[0].meta!, ["tab-group"]).attributes["tab-group"];
  const panes = new Map<string, Node>();
  for (const code of run) {
    const language = LANGUAGES[code.lang ?? ""];
    if (!language) {
      file.fail(
        `Code tabs that mix TypeScript and Python can only hold ts and python fences, not "${code.lang}"`,
        code,
      );
    }
    const { attributes, rest } = parseCodeBlockAttributes(code.meta!, ["tab", "tab-group"]);
    code.meta = rest.trim();
    const tab = attributes.tab!;
    const key = `${language}\0${tab}`;
    if (!panes.has(key)) panes.set(key, jsx("LanguageCodeTab", { value: tab, language }, []));
    panes.get(key)!.children!.push(code);
  }
  return jsx("LanguageCodeTabs", group ? { groupId: group } : {}, [...panes.values()]);
}
