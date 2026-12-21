import styles from "./landing.module.css";

/* The page's code, set quietly: ink for the code, grey for keywords, and
   colour only on the line that matters, a green wash with a 2px rule.
   Static, so it renders on the server in both themes. */
export type CodeLine = { text: string; mark?: boolean };

const KEYWORDS = new Set(["import", "from", "const", "new", "await", "true", "false"]);
/* Strings, keywords, property names (a word before a colon) and calls (a
   word before a bracket). Only the hero colours the last two. */
const TOKEN = /("[^"]*"|\b(?:import|from|const|new|await|true|false)\b|\b\w+(?=:)|\b\w+(?=\())/;

export function tokens(text: string) {
  return text
    .split(TOKEN)
    .filter(Boolean)
    .map((part, i) => {
      const word = /^\w+$/.test(part) && !KEYWORDS.has(part);
      const kind = part.startsWith('"')
        ? "string"
        : KEYWORDS.has(part)
          ? "keyword"
          : word && text.includes(`${part}:`)
            ? "prop"
            : word && text.includes(`${part}(`)
              ? "call"
              : undefined;
      return (
        <span key={i} data-kind={kind}>
          {part}
        </span>
      );
    });
}

/* A whole example as lines, with the lines to mark by index. */
export const linesOf = (code: string, mark: number[] = []): CodeLine[] =>
  code.split("\n").map((text, i) => ({ text, mark: mark.includes(i) }));

export function CodeBody({ lines }: { lines: CodeLine[] }) {
  return (
    <pre className={styles.code}>
      <code>
        {lines.map((line, i) => (
          <span key={i} className={styles.codeLine} data-mark={line.mark ? true : undefined}>
            <span className={styles.codeSign} aria-hidden="true" />
            {tokens(line.text)}
            {"\n"}
          </span>
        ))}
      </code>
    </pre>
  );
}
