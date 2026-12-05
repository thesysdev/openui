import styles from "./RecoverySankey.module.css";

/* A panel for the Autofix dashboard, under its summary cards: where the 30
   days' errors went. Every error is recoverable or not; Autofix fixes most
   of the recoverable ones, and the rest (its misses and everything it can't
   fix) go to Debug. The numbers are the cards': 3,382 = 2,174 + 1,208, and
   1,913 fixed + 1,469 to Debug.

   One drawing across the panel, inside its padding, scaled evenly so curves and
   type stay true. Node bars at its ends and centre. Each band
   is a soft gradient between its ends' colours under the dashboard's
   pattern for where it lands (dots recoverable, a 45° hatch failed, a -45°
   hatch fixed, fine lines to Debug), the pattern fading in toward its
   target. Labels sit inside the bands. */

const ERRORS = 3_382;
const RECOVERABLE = 2_174;
const NON_RECOVERABLE = ERRORS - RECOVERABLE;
const FIXED = 1_913;
const MISSED = RECOVERABLE - FIXED;
const TO_DEBUG = MISSED + NON_RECOVERABLE;

const VB_W = 1000;
const VB_H = 196;
const BAR = 6;
const X = [0, (VB_W - BAR) / 2, VB_W - BAR];
const TOP = 4;
const BOTTOM = 14;
const GAP = 12;
const s = (VB_H - TOP - BOTTOM - GAP) / ERRORS;

type Tone = "total" | "recoverable" | "failed" | "recovered" | "debug";
type Node = { x: number; y: number; h: number; tone: Tone; label: string; value: number };

const mk = (x: number, y: number, v: number, tone: Tone, label: string): Node => ({
  x,
  y,
  h: v * s,
  tone,
  label,
  value: v,
});

const errors = mk(X[0], TOP + GAP / 2, ERRORS, "total", "Errors");
const recoverable = mk(X[1], TOP, RECOVERABLE, "recoverable", "Recoverable");
const nonRecoverable = mk(
  X[1],
  TOP + RECOVERABLE * s + GAP,
  NON_RECOVERABLE,
  "failed",
  "Non-recoverable",
);
const fixed = mk(X[2], TOP, FIXED, "recovered", "Fixed by Autofix");
const debug = mk(X[2], TOP + FIXED * s + GAP, TO_DEBUG, "debug", "To Debug");

/* A band from one node's right edge to the next's left, `v` thick, leaving
   at `sy` and arriving at `ty`, the curve's handles at the midpoint. */
function band(from: Node, sy: number, to: Node, ty: number, v: number) {
  const x0 = from.x + BAR;
  const x1 = to.x;
  const m = (x0 + x1) / 2;
  const t = v * s;
  return `M${x0},${sy} C${m},${sy} ${m},${ty} ${x1},${ty} L${x1},${ty + t} C${m},${ty + t} ${m},${sy + t} ${x0},${sy + t} Z`;
}

const LINKS = [
  {
    id: "e-r",
    from: errors,
    to: recoverable,
    d: band(errors, errors.y, recoverable, recoverable.y, RECOVERABLE),
  },
  {
    id: "e-n",
    from: errors,
    to: nonRecoverable,
    d: band(errors, errors.y + RECOVERABLE * s, nonRecoverable, nonRecoverable.y, NON_RECOVERABLE),
  },
  {
    id: "r-f",
    from: recoverable,
    to: fixed,
    d: band(recoverable, recoverable.y, fixed, fixed.y, FIXED),
  },
  {
    id: "r-d",
    from: recoverable,
    to: debug,
    d: band(recoverable, recoverable.y + FIXED * s, debug, debug.y, MISSED),
  },
  {
    id: "n-d",
    from: nonRecoverable,
    to: debug,
    d: band(nonRecoverable, nonRecoverable.y, debug, debug.y + MISSED * s, NON_RECOVERABLE),
  },
];

const NODES = [errors, recoverable, nonRecoverable, fixed, debug];

const n = (v: number) => v.toLocaleString("en-US");

/* A node's label, inside the bands: the value over its name, centred on
   the node. The first and middle columns' sit just right of their bar, in
   the bands leaving it; the last column's just left of its bar, in the
   bands arriving. */
function Label({ node }: { node: Node }) {
  const last = node.x === X[2];
  const x = last ? node.x - 12 : node.x + BAR + 12;
  const cy = node.y + node.h / 2;
  return (
    <text x={x} textAnchor={last ? "end" : "start"} className={styles.label}>
      <tspan x={x} y={cy - 2} className={styles.value}>
        {n(node.value)}
      </tspan>
      <tspan x={x} y={cy + 14} className={styles.name}>
        {node.label}
      </tspan>
    </text>
  );
}

/* The patterns, one per landing tone, in the dashboard's language. */
function Patterns() {
  return (
    <>
      <pattern
        id="sankey-p-recoverable"
        width="4"
        height="4"
        patternUnits="userSpaceOnUse"
        className={styles.pattern}
        data-tone="recoverable"
      >
        <circle cx="2" cy="2" r="0.9" />
      </pattern>
      <pattern
        id="sankey-p-failed"
        width="3.5"
        height="3.5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
        className={styles.pattern}
        data-tone="failed"
      >
        <rect width="1" height="3.5" />
      </pattern>
      <pattern
        id="sankey-p-recovered"
        width="3.5"
        height="3.5"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(-45)"
        className={styles.pattern}
        data-tone="recovered"
      >
        <rect width="1" height="3.5" />
      </pattern>
      <pattern
        id="sankey-p-debug"
        width="4"
        height="3"
        patternUnits="userSpaceOnUse"
        className={styles.pattern}
        data-tone="debug"
      >
        <rect width="4" height="1" />
      </pattern>
    </>
  );
}

export function RecoverySankey() {
  /* Each column pair's span, for the gradients and the patterns' fade. */
  const spans = [
    { id: "a", x1: X[0] + BAR, x2: X[1] },
    { id: "b", x1: X[1] + BAR, x2: X[2] },
  ];
  const spanOf = (link: (typeof LINKS)[number]) => (link.from.x === X[0] ? "a" : "b");
  return (
    <div className={styles.panel}>
      <div className={styles.head}>
        <span className={styles.title}>Recovery flow</span>
        <span className={styles.note}>
          <b>{Math.round((FIXED / RECOVERABLE) * 100)}%</b> of recoverable errors fixed
        </span>
      </div>
      <svg className={styles.chart} viewBox={`0 0 ${VB_W} ${VB_H}`} aria-hidden="true">
        <defs>
          {LINKS.map((link) => (
            <linearGradient
              key={link.id}
              id={`sankey-g-${link.id}`}
              gradientUnits="userSpaceOnUse"
              x1={link.from.x}
              x2={link.to.x}
            >
              <stop offset="0" className={styles.stop} data-tone={link.from.tone} />
              <stop offset="1" className={styles.stop} data-tone={link.to.tone} />
            </linearGradient>
          ))}
          {spans.map((span) => (
            <linearGradient
              key={span.id}
              id={`sankey-fade-${span.id}`}
              gradientUnits="userSpaceOnUse"
              x1={span.x1}
              x2={span.x2}
            >
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset="1" stopColor="#fff" stopOpacity="1" />
            </linearGradient>
          ))}
          {spans.map((span) => (
            <mask key={span.id} id={`sankey-m-${span.id}`} maskUnits="userSpaceOnUse">
              <rect width={VB_W} height={VB_H} fill={`url(#sankey-fade-${span.id})`} />
            </mask>
          ))}
          <Patterns />
        </defs>
        {LINKS.map((link) => (
          <g key={link.id}>
            <path d={link.d} fill={`url(#sankey-g-${link.id})`} />
            <path
              d={link.d}
              fill={`url(#sankey-p-${link.to.tone})`}
              mask={`url(#sankey-m-${spanOf(link)})`}
            />
          </g>
        ))}
        {NODES.map((node) => (
          <rect
            key={node.label}
            x={node.x}
            y={node.y}
            width={BAR}
            height={node.h}
            rx={BAR / 2}
            className={styles.node}
            data-tone={node.tone}
          />
        ))}
        {NODES.map((node) => (
          <Label key={node.label} node={node} />
        ))}
      </svg>
    </div>
  );
}
