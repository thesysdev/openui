import styles from "./DashboardCodeScreen.module.css";
import screen from "./OpenDashboardsScreen.module.css";

/* The API side of the fork: the `dashboards.create` example from the Generate
   docs (content/docs/dashboards/create/index.mdx), word for word. The two long
   prompt lines soft-wrap, as an editor would, onto unnumbered rows. Drawn on
   the same 1200 x 760 canvas and palette as OpenDashboardsScreen so the two
   cards' windows scale and theme alike. */

const W = 1200;
const H = 760;
const GUTTER = 60;
const CODE_X = 96;
const FIRST_ROW = 60;
const ROW_HEIGHT = 36;

type Kind = "kw" | "str" | "fn";
type Token = readonly [text: string, kind?: Kind];
/* `line` is the source line number; a wrapped row has none. */
type Row = { line?: number; tokens: Token[] };

const ROWS: Row[] = [
  {
    line: 1,
    tokens: [
      ["import", "kw"],
      [" { dashboards } "],
      ["from", "kw"],
      [" "],
      ['"@/lib/openui"', "str"],
      [";"],
    ],
  },
  { line: 2, tokens: [] },
  {
    line: 3,
    tokens: [
      ["const", "kw"],
      [" response = "],
      ["await", "kw"],
      [" dashboards."],
      ["create", "fn"],
      ["("],
    ],
  },
  { line: 4, tokens: [["  {"]] },
  { line: 5, tokens: [["    title: "], ['"Orders, last 30 days"', "str"], [","]] },
  { line: 6, tokens: [["    prompt:"]] },
  {
    line: 7,
    tokens: [
      ["      "],
      ['"Daily orders and revenue for the last 30 days as a line chart, a KPI ', "str"],
    ],
  },
  { tokens: [["       "], ['row with total revenue, "', "str"], [" +"]] },
  {
    line: 8,
    tokens: [
      ["      "],
      ['"order count, and refund rate, and a table of the 10 largest orders. ', "str"],
    ],
  },
  { tokens: [["       "], ['Add a status filter."', "str"], [","]] },
  { line: 9, tokens: [["  },"]] },
  { line: 10, tokens: [["  { userId: session.user.id },"]] },
  { line: 11, tokens: [["  { signal: request.signal },"]] },
  { line: 12, tokens: [[");"]] },
];

export function DashboardCodeScreen({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={`${screen.screen} ${className}`}
      role="img"
      aria-label="Code that creates a dashboard from a title and a prompt with dashboards.create"
    >
      <defs>
        <clipPath id="od-code-window">
          <rect width={W} height={H} rx={16} />
        </clipPath>
      </defs>

      <g clipPath="url(#od-code-window)">
        <rect width={W} height={H} className={screen.surface} />

        {ROWS.map((row, index) => {
          const y = FIRST_ROW + index * ROW_HEIGHT;
          return (
            <g key={index}>
              {row.line !== undefined && (
                <text
                  x={GUTTER}
                  y={y}
                  textAnchor="end"
                  className={`${screen.faint} ${styles.mono}`}
                >
                  {row.line}
                </text>
              )}
              <text
                x={CODE_X}
                y={y}
                xmlSpace="preserve"
                className={`${screen.text} ${styles.mono}`}
              >
                {row.tokens.map(([text, kind], j) => (
                  <tspan key={j} className={kind ? styles[kind] : undefined}>
                    {text}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}
