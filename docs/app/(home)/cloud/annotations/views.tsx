import { Mark } from "@/components/charts/primitives";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bot,
  Box,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Coins,
  Copy,
  Ellipsis,
  Expand,
  Link2,
  ListFilter,
  MessageSquare,
  Minus,
  Network,
  PanelRight,
  Paperclip,
  RotateCw,
  Route,
  Share,
  Share2,
  SlidersHorizontal,
  Timer,
  UserRound,
  Wrench,
  X,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import styles from "./views.module.css";

/* Stills of the OpenUI Console's observability pages, drawn from the
   product: the sessions list, one session opened, the trace behind one of
   its answers, and the notes the team left. They share one app (a trip
   planner) and one open session, the Egypt trip, so the counts agree:
   its 26 messages are 13 user turns and 13 agent turns. Each fills its
   window and runs off the bottom, as the reliability page's stills do. */

const MODELS = {
  claude: { mark: "anthropic", name: "Claude Opus 5.5" },
  gemini: { mark: "gemini", name: "Gemini 3.8 Flash" },
} as const;

type ModelId = keyof typeof MODELS;

/* The open session's request, as the user typed it. */
const EGYPT = "Plan 10 days in Egypt, 7 to 17 Dec: Cairo, Luxor, Sharm, then Dahab";

function Icon({ children }: { children: ReactNode }) {
  return <span className={styles.icon}>{children}</span>;
}

/* The page's title and its controls: the range, then view, filter and
   refresh, then the page's one action, if it has one, rightmost. */
function Top({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className={styles.top}>
      <span className={styles.pageTitle}>{title}</span>
      <span className={styles.tools}>
        <span className={styles.range}>
          <Calendar />
          <b>30d</b>
        </span>
        <Icon>
          <SlidersHorizontal />
        </Icon>
        <Icon>
          <ListFilter />
        </Icon>
        <Icon>
          <RotateCw />
        </Icon>
        {action}
      </span>
    </div>
  );
}

function ModelMark({ id }: { id: ModelId }) {
  return (
    <span className={styles.mark} data-mark={MODELS[id].mark}>
      <Mark id={MODELS[id].mark} />
    </span>
  );
}

/* The date in ink, the time a step quieter. */
function Stamp({ time }: { time: string }) {
  return (
    <span className={styles.stamp}>
      06 Dec ’26 <i>{time}</i>
    </span>
  );
}

/* ---------- Sessions ---------- */

/* Where a session is in the team's review, each in its own colour. */
const STATUSES = {
  needs: { label: "Needs review", tone: "amber", count: 12 },
  review: { label: "In review", tone: "blue", count: 3 },
  done: { label: "Reviewed", tone: "green", count: 41 },
} as const;

type StatusId = keyof typeof STATUSES;

function Status({ id }: { id?: StatusId }) {
  if (!id) return <span className={styles.none}>—</span>;
  return (
    <span className={styles.statusChip} data-tone={STATUSES[id].tone}>
      {STATUSES[id].label}
    </span>
  );
}

const SESSIONS: {
  title: string;
  status?: StatusId;
  models: ModelId[];
  messages: number;
  errors: number;
  last: string;
}[] = [
  {
    title: "Show me net sales vs target by region",
    status: "done",
    models: ["claude"],
    messages: 8,
    errors: 0,
    last: "08:43",
  },
  {
    title: EGYPT,
    status: "needs",
    models: ["gemini", "gemini"],
    messages: 26,
    errors: 2,
    last: "08:23",
  },
  { title: "china beijing", models: ["gemini"], messages: 6, errors: 2, last: "07:59" },
  {
    title: "Show me customers by brand for lifetime value",
    status: "done",
    models: ["claude"],
    messages: 16,
    errors: 0,
    last: "07:51",
  },
  {
    title: "Plan a trip to Hakone, Japan",
    status: "needs",
    models: ["gemini"],
    messages: 2,
    errors: 1,
    last: "07:43",
  },
  {
    title: "Four days in Kyoto",
    status: "review",
    models: ["gemini"],
    messages: 12,
    errors: 0,
    last: "07:43",
  },
  {
    title: "A five days in hungary austria czech republic",
    models: ["gemini", "gemini"],
    messages: 6,
    errors: 1,
    last: "07:15",
  },
  {
    title: "Show me top products by category for Q4",
    status: "done",
    models: ["claude"],
    messages: 4,
    errors: 0,
    last: "06:32",
  },
  { title: "travel to japan", models: ["gemini"], messages: 8, errors: 3, last: "06:08" },
  {
    title: "Show me net sales vs target by region",
    models: ["claude"],
    messages: 16,
    errors: 0,
    last: "05:53",
  },
  {
    title: "Compare refunds by channel this month",
    status: "review",
    models: ["claude"],
    messages: 10,
    errors: 1,
    last: "05:24",
  },
  {
    title: "A weekend in Lisbon with two kids",
    models: ["gemini"],
    messages: 14,
    errors: 0,
    last: "05:06",
  },
];

/* Sessions a day over the 30 days, for the count's sparkline: steady, then
   a step up in the last week. Deterministic, so server and client agree. */
const SPARK = Array.from({ length: 30 }, (_, i) => {
  const wave = Math.sin(i * 1.7) * 1.6 + Math.sin(i * 0.6) * 1.2;
  return 7 + wave + (i > 22 ? 4 : 0);
});

function Spark() {
  const max = Math.max(...SPARK);
  const points = SPARK.map(
    (v, i) => `${((i / (SPARK.length - 1)) * 100).toFixed(1)},${(22 - (v / max) * 18).toFixed(1)}`,
  ).join(" ");
  return (
    <svg className={styles.spark} viewBox="0 0 100 24" preserveAspectRatio="none">
      <polyline points={points} />
    </svg>
  );
}

export function SessionsView({ inConsole = false }: { inConsole?: boolean }) {
  return (
    <div className={`${styles.view} ${inConsole ? styles.inConsole : styles.fadeRows}`}>
      <Top title="Sessions" />
      {/* The review tabs: every session, then each status with its count. */}
      <div className={styles.statusTabs}>
        <span data-active="true">
          All <b>290</b>
        </span>
        {(Object.keys(STATUSES) as StatusId[]).map((id) => (
          <span key={id} className={styles.statusChip} data-tone={STATUSES[id].tone}>
            {STATUSES[id].label} <b>{STATUSES[id].count}</b>
          </span>
        ))}
      </div>
      <div className={`${styles.table} ${styles.sessions}`}>
        <div className={styles.head}>
          <span className={styles.stat}>
            <span>Sessions</span>
            <b>290</b>
            <Spark />
          </span>
          <span className={styles.stat}>
            <span>Status</span>
          </span>
          <span className={styles.stat}>
            <span>Models</span>
          </span>
          <span className={styles.stat} data-col="num">
            <span>Messages</span>
          </span>
          <span className={styles.stat} data-col="errors">
            <span>Errors</span>
          </span>
          <span className={styles.stat} data-col="last">
            <span>Last message</span>
          </span>
        </div>
        {SESSIONS.map((session) => (
          <div
            key={`${session.title}-${session.last}`}
            className={styles.row}
            data-active={session.title === EGYPT || undefined}
          >
            <span className={styles.titleCell}>
              <MessageSquare />
              <span>{session.title}</span>
            </span>
            <span>
              <Status id={session.status} />
            </span>
            <span className={styles.models}>
              {session.models.map((id, i) => (
                <ModelMark key={`${id}-${i}`} id={id} />
              ))}
              {session.models.length === 1 ? (
                <span className={styles.modelName}>{MODELS[session.models[0]].name}</span>
              ) : null}
            </span>
            <span className={styles.num}>{session.messages}</span>
            <span
              className={styles.errors}
              data-col="errors"
              data-some={session.errors > 0 || undefined}
            >
              {session.errors > 0 ? <i /> : null}
              {session.errors}
            </span>
            <span data-col="last">
              <Stamp time={session.last} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- One session ---------- */

/* The agent's answer in OpenUI Lang: each statement's name, the component
   it builds, and its arguments. */
const ANSWER: [string, string, string][] = [
  ["root", "Chat", `([h, p, route, places, replan, f], "Cairo")`],
  ["h", "Headline", `("Ten packed days down the Nile and into the Red Sea")`],
  [
    "p",
    "Pull",
    `("From the alleys of Zamalek to the ruins of Thebes and the reefs of Dahab, the route is locked in.")`,
  ],
  ["route", "Route", `("Your route across Egypt", [s1, s2, s3, s4])`],
  ["s1", "Stop", `("Cairo", "Zamalek", "Fly 1 hr to Luxor")`],
  ["s2", "Stop", `("Luxor", "Luxor", "Fly 1 hr to Sharm el-Sheikh")`],
  ["s3", "Stop", `("Sharm el-Sheikh", "Sharm El Sheikh", "Taxi 1 hr up the coast")`],
  ["s4", "Stop", `("Dahab", "Dahab")`],
  ["places", "Places", `([p1, p2, p3])`],
  ["p1", "Place", `("Blue Hole", "Blue Hole (Red Sea)", "Legendary Red Sea shore dive")`],
  ["p2", "Place", `("Valley of the Kings", "Valley of the Kings", "Pharaonic tombs")`],
  ["p3", "Place", `("Khan el-Khalili", "Khan el-Khalili", "Labyrinthine bazaar")`],
  ["f", "FollowUps", `([f1, f2, f3, f4])`],
  ["f1", "Option", `("Where should we stay in Dahab?", null, "stay")`],
  ["f2", "Option", `("Where to eat in Zamalek?", null, "food")`],
];

/* The answer to the follow-up: the three stays search_stays found. */
const STAYS: [string, string, string][] = [
  ["root", "Chat", `([h, stays, f], "Dahab")`],
  ["h", "Headline", `("Three stays on the Dahab shore")`],
  ["stays", "Stays", `([st1, st2, st3])`],
  ["st1", "Stay", `("Swiss Inn Dahab", "Lighthouse", "$84 a night")`],
  ["st2", "Stay", `("Dahab Paradise", "Assala", "$62 a night")`],
  ["st3", "Stay", `("Le Méridien Dahab", "Mashraba", "$128 a night")`],
];

/* Punctuation and nulls, which the code reads in faint ink; strings and
   names stay in full ink. */
const QUIET = /("[^"]*"|\bnull\b|[()[\]])/;

/* OpenUI Lang, coloured as the console colours it: the name, the
   component it builds in violet, then its arguments with the brackets and
   nulls faint. */
function Lang({ lines }: { lines: [string, string, string][] }) {
  return (
    <code className={styles.lang}>
      {lines.map(([name, component, args]) => (
        <span key={name}>
          {name} <i>=</i> <b>{component}</b>
          {args
            .split(QUIET)
            .map((part, i) =>
              part.startsWith('"') || !QUIET.test(part) ? part : <i key={i}>{part}</i>,
            )}
        </span>
      ))}
    </code>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={styles.fact}>
      <span className={styles.factLabel}>{label}</span>
      <span className={styles.factValue}>{children}</span>
    </div>
  );
}

/* The session's numbers, the first things a reviewer checks: its 26
   messages over 29 minutes (07:54 to 08:23, as the sessions list has it),
   its 2 errors (why it needs review), how long its answers took, and its tokens (51,113 in and
   22,095 out) with what they cost. */
const STATS: { value: string; label: string; error?: boolean }[] = [
  { value: "26", label: "Messages" },
  { value: "29m", label: "Duration" },
  { value: "2", label: "Errors", error: true },
  { value: "3.8 s", label: "Avg latency" },
  { value: "73,208", label: "Tokens" },
  { value: "$0.07", label: "Cost" },
];

/* The session's details, laid out as a detail pane: where it is in review
   and what it ran on, the request it answers when the conversation is not
   beside it, its numbers in a grid, then its ID and times. */
function Details({ quote = false }: { quote?: boolean }) {
  return (
    <div className={styles.detailBody}>
      <div className={styles.chips}>
        <span className={styles.statusChip} data-tone="amber">
          Needs review
        </span>
        <span className={styles.chip}>
          <ModelMark id="gemini" />
          gemini-3.8-flash
        </span>
      </div>
      {quote ? (
        <div className={styles.quote}>
          <i className={styles.avatar} data-tone="slate">
            <UserRound />
          </i>
          <p>“{EGYPT}”</p>
        </div>
      ) : null}
      <div className={styles.statGrid}>
        {STATS.map((stat) => (
          <span key={stat.label}>
            <b>
              {stat.error ? <i className={styles.errorDot} /> : null}
              {stat.value}
            </b>
            {stat.label}
          </span>
        ))}
      </div>
      <div>
        <Fact label="Session ID">
          <span className={styles.idLine}>
            <code>8ef51683-d0f4-4076-a105-a89d9a0eba6c</code>
            <Copy />
          </span>
        </Fact>
        <Fact label="First message">06 Dec 2026 · 07:54</Fact>
        <Fact label="Last updated">06 Dec 2026 · 08:23</Fact>
      </div>
    </div>
  );
}

/* The session's title bar: back, the request, then copy, more, share and
   the panel toggle. */
function ReplayTop() {
  return (
    <div className={styles.replayTop}>
      <ChevronLeft className={styles.back} />
      <span className={styles.replayTitle}>{EGYPT}</span>
      <span className={styles.tools}>
        <Icon>
          <Copy />
        </Icon>
        <Icon>
          <Ellipsis />
        </Icon>
        <Icon>
          <Share2 />
        </Icon>
        <Icon>
          <PanelRight />
        </Icon>
      </span>
    </div>
  );
}

function UserTurn({ notes }: { notes?: number }) {
  return (
    <div className={styles.turn}>
      <span className={styles.turnLabel}>
        User
        {notes ? <i className={styles.count}>{notes}</i> : null}
      </span>
      <p>{EGYPT}</p>
    </div>
  );
}

function ToolCall() {
  return (
    <div className={styles.call}>
      <ChevronRight />
      <Wrench />
      Called <code>search_stays</code>
      <span>· result sent</span>
    </div>
  );
}

function AgentTurn({
  lines,
  answer = ANSWER,
  className = "",
}: {
  lines: number;
  answer?: [string, string, string][];
  className?: string;
}) {
  return (
    <div className={`${styles.turn} ${className}`}>
      <span className={styles.turnLabel}>
        Agent
        <span className={styles.turnKind}>
          <Copy />
          OpenUI Lang
        </span>
      </span>
      <Lang lines={answer.slice(0, lines)} />
    </div>
  );
}

/* The session's side panel, open on its details: its tabs, the notes
   tab counting the one note on it, then copy link and close. */
function DetailsPanel({ quote = false }: { quote?: boolean }) {
  return (
    <aside className={styles.details}>
      <div className={styles.tabs}>
        <span>
          Annotations <b>1</b>
        </span>
        <span data-active="true">Details</span>
        <span className={styles.tools}>
          <Icon>
            <Link2 />
          </Icon>
          <Icon>
            <X />
          </Icon>
        </span>
      </div>
      <Details quote={quote} />
    </aside>
  );
}

/* One session's details, close up: the panel opened wide over the
   session's grey ground, quoting the request since the conversation is
   not beside it. */
export function SessionDetailsView() {
  return (
    <div className={`${styles.view} ${styles.detailsView}`}>
      <DetailsPanel quote />
    </div>
  );
}

/* Annotating, close up: the exchange the note is on, framed in blue with
   its count, and the note being written in the bar along the frame's
   foot. It is Leo's, which the Annotations page lists as posted. The next
   turn shows faintly under it. In the console the session's title bar
   tops it and its details panel sits beside it. */
export function AnnotateView({ inConsole = false }: { inConsole?: boolean }) {
  const stage = (
    <div className={styles.annotateStage}>
      <div className={styles.framed}>
        <div className={styles.frame}>
          <UserTurn notes={1} />
          <ToolCall />
          <AgentTurn lines={inConsole ? 5 : ANSWER.length} className={styles.answer} />
          <div className={styles.comment}>
            <i className={styles.avatar} data-tone="green">
              L
            </i>
            <span>
              <b>@Priya</b> can each stop link to its map?
            </span>
            <i className={styles.sendButton}>
              <ArrowUp />
            </i>
          </div>
        </div>
        {inConsole ? null : (
          <div className={`${styles.turn} ${styles.nextTurn}`}>
            <span className={styles.turnLabel}>User</span>
            <p>Where should we stay in Dahab?</p>
          </div>
        )}
      </div>
      {/* The console has room for the next turn too: the follow-up and
          the start of its answer, running off the foot of the screen. */}
      {inConsole ? (
        <div className={styles.followUp}>
          <div className={styles.turn}>
            <span className={styles.turnLabel}>User</span>
            <p>Where should we stay in Dahab?</p>
          </div>
          <AgentTurn lines={STAYS.length} answer={STAYS} className={styles.answer} />
        </div>
      ) : null}
    </div>
  );
  return (
    <div className={`${styles.view} ${styles.replay} ${inConsole ? styles.inConsole : ""}`}>
      {inConsole ? (
        <>
          <ReplayTop />
          <div className={styles.replayBody}>
            {stage}
            <DetailsPanel />
          </div>
        </>
      ) : (
        stage
      )}
    </div>
  );
}

/* The trace behind the answer, opened over the whole console: the screen
   dims, sidebar and all, and the trace slides in from the right as a
   drawer, leaving the session's left edge in view. */
export function TraceDrawer() {
  return (
    <div className={`${styles.view} ${styles.overlay}`}>
      <span className={styles.scrim} />
      <div className={styles.drawer}>
        <TraceView inConsole />
      </div>
    </div>
  );
}

/* ---------- The trace behind one answer ---------- */

/* The path in mono, its slashes faint. */
function Endpoint({ path }: { path: string }) {
  return (
    <span className={styles.endpoint}>
      {path
        .split("/")
        .filter(Boolean)
        .map((part, i) => (
          <span key={`${i}-${part}`}>
            <i>/</i>
            {part}
          </span>
        ))}
    </span>
  );
}

/* Turn 2's trace, 4.65 s end to end, in seconds from its start: the
   request through the gateway, the model planning and calling
   search_stays, the tool's own HTTP call, then the model answering,
   streamed back as 15 statements of OpenUI Lang. */
const TOTAL = 4.65;

type SpanKind = "req" | "gw" | "llm" | "tool" | "http" | "try" | "out";

const KIND_LABEL: Record<SpanKind, string> = {
  req: "REQ",
  gw: "GW",
  llm: "LLM",
  tool: "TOOL",
  http: "HTTP",
  try: "TRY",
  out: "OUT",
};

const SPANS: {
  id: string;
  kind: SpanKind;
  name: ReactNode;
  start: number;
  length: number;
  depth: number;
}[] = [
  {
    id: "req",
    kind: "req",
    name: <Endpoint path="/v1/embed/chat/completions" />,
    start: 0,
    length: 4.65,
    depth: 0,
  },
  { id: "gw", kind: "gw", name: "Route and auth", start: 0.01, length: 0.05, depth: 1 },
  {
    id: "plan",
    kind: "llm",
    name: (
      <>
        Plan <i>·</i> gemini-3.8-flash
      </>
    ),
    start: 0.06,
    length: 1.32,
    depth: 1,
  },
  { id: "tool", kind: "tool", name: "search_stays", start: 1.4, length: 0.62, depth: 1 },
  {
    id: "http",
    kind: "http",
    name: (
      <>
        GET <i>/v2/search</i>
      </>
    ),
    start: 1.43,
    length: 0.55,
    depth: 2,
  },
  {
    id: "answer",
    kind: "llm",
    name: (
      <>
        Answer <i>·</i> gemini-3.8-flash
      </>
    ),
    start: 2.04,
    length: 2.55,
    depth: 1,
  },
  { id: "try", kind: "try", name: "GoogleVertexAiClient", start: 2.04, length: 2.55, depth: 2 },
  {
    id: "out",
    kind: "out",
    name: (
      <>
        Stream <i>·</i> 15 statements
      </>
    ),
    start: 2.61,
    length: 2.01,
    depth: 1,
  },
];

/* The answer's first token, 0.57 s into its call. */
const FIRST_TOKEN = 2.61;

const pct = (seconds: number) => `${((seconds / TOTAL) * 100).toFixed(2)}%`;
const duration = (seconds: number) =>
  seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)} s`;

export function TraceView({ inConsole = false }: { inConsole?: boolean }) {
  return (
    <div className={`${styles.view} ${styles.trace} ${inConsole ? styles.inConsole : ""}`}>
      <div className={styles.traceTop}>
        <Icon>
          <ArrowUp />
        </Icon>
        <Icon>
          <ArrowDown />
        </Icon>
        <span className={styles.traceTitle}>
          Turn 2 <i>of 13</i>
        </span>
        <span className={styles.badge}>
          <Network />
          Gateway
        </span>
        <span className={styles.badge} data-tone="ok">
          <CircleCheck />
          Success
        </span>
        <span className={styles.badge}>
          <Timer />
          4.65 s
        </span>
        <span className={styles.tools}>
          <Icon>
            <Expand />
          </Icon>
          <Icon>
            <Share />
          </Icon>
          <Icon>
            <X />
          </Icon>
        </span>
      </div>
      <div className={styles.traceBody}>
        <div className={styles.timeline}>
          <div className={styles.tlTabs}>
            <span data-active="true">Timeline</span>
            <span>Messages</span>
            <span className={styles.tlCount}>{SPANS.length} spans</span>
            <ListFilter className={styles.tlFilter} />
          </div>
          <div
            className={styles.tlRows}
            style={{ "--first": FIRST_TOKEN / TOTAL } as CSSProperties}
          >
            <span className={styles.firstToken}>
              <b>First token</b>
            </span>
            {SPANS.map((span) => (
              <div
                key={span.id}
                className={styles.tlRow}
                data-kind={span.kind}
                data-active={span.id === "answer" || undefined}
              >
                <span className={styles.tlName} style={{ "--depth": span.depth } as CSSProperties}>
                  <i className={styles.kind}>{KIND_LABEL[span.kind]}</i>
                  <span className={styles.tlLabel}>{span.name}</span>
                </span>
                <span className={styles.tlTrack}>
                  <span
                    className={styles.bar}
                    data-outside={span.length / TOTAL < 0.2 || undefined}
                    style={{ left: pct(span.start), width: pct(span.length) }}
                  >
                    <b>{duration(span.length)}</b>
                  </span>
                </span>
              </div>
            ))}
          </div>
          <div className={styles.axis}>
            {[0, 1, 2, 3, 4].map((second) => (
              <span key={second} style={{ left: pct(second) }}>
                {second} s
              </span>
            ))}
          </div>
        </div>
        <aside className={styles.traceSide}>
          <div className={styles.traceHead}>
            <b>Trace</b>
            <span>60m ago</span>
            <Copy />
          </div>
          <div className={styles.traceFacts}>
            <span>
              <MessageSquare />
              <u>{EGYPT}</u>
            </span>
            <span>
              <Route />
              <Endpoint path="/v1/embed/chat/completions" />
            </span>
            <span>
              <Box />
              <ModelMark id="gemini" />
              <span>google/gemini-3.8-flash</span>
            </span>
            <span>
              <Timer />
              4.65 s
            </span>
            <span>
              <Activity />
              <em className={styles.ok}>200</em>
              OK
            </span>
            <span>
              <RotateCw />—
            </span>
            <span>
              <Coins />
              7,083 <i>→</i> 526
            </span>
          </div>
          <div className={styles.io}>
            <span className={styles.ioHead}>
              <b>Input</b> 4 messages
              <ArrowUpRight />
            </span>
            <div className={styles.ioCard}>
              <span className={styles.ioRole}>Tool</span>
              <span className={styles.ioMeta}>
                Result <code>call_1098226464377128</code>
              </span>
              <code className={styles.ioBody}>
                {`{"stays":[{"name":"Swiss Inn Dahab","nights":4},{"name":"Dahab Paradise"`}
              </code>
            </div>
          </div>
          <div className={styles.io}>
            <span className={styles.ioHead}>
              <b>Output</b> 1 message
              <ArrowUpRight />
            </span>
            <div className={styles.ioCard}>
              <span className={styles.ioRole}>Assistant</span>
              <Lang lines={ANSWER.slice(0, 5)} />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------- Annotations ---------- */

const PEOPLE = {
  maya: { name: "Maya", tone: "violet" },
  leo: { name: "Leo", tone: "green" },
  priya: { name: "Priya", tone: "amber" },
  sam: { name: "Sam", tone: "slate" },
} as const;

/* A note: who left it, its text with @mentions, the session it is on.
   `fix` marks the three picked for the coding agent: the short name the
   prompt calls it, its session's id, and the issue. */
const NOTES: {
  by: keyof typeof PEOPLE;
  text: (string | { mention: string })[];
  session: string;
  when: string;
  fix?: { name: string; id: string; issue: ReactNode };
}[] = [
  {
    by: "leo",
    text: ["The route card reads well. ", { mention: "Priya" }, " can each stop link to its map?"],
    session: EGYPT,
    when: "12m ago",
  },
  {
    by: "maya",
    text: [
      "Great one. The guest counter rescales the whole shopping list. ",
      { mention: "Sam" },
      " let us use this in the demo.",
    ],
    session: "Plan a dinner menu for friends, with a shopping list",
    when: "2h ago",
  },
  {
    by: "maya",
    text: [
      { mention: "Sam" },
      " ",
      { mention: "Priya" },
      " the cards render, but only 20 of the 25 devices came through.",
    ],
    session: "Render today’s top 25 devices",
    when: "5h ago",
    fix: {
      name: "Top 25 devices",
      id: "ses_8f2a41c0",
      issue: (
        <>
          Only 20 of the 25 device cards render. The answer streams all 25 <code>DeviceCard</code>s,
          but 5 have no <code>price</code> and fail validation.
        </>
      ),
    },
  },
  {
    by: "priya",
    text: ["search_stays came back empty for Hakone. ", { mention: "Leo" }, " is it timing out?"],
    session: "Plan a trip to Hakone, Japan",
    when: "8h ago",
    fix: {
      name: "Hakone trip",
      id: "ses_3c91d7e2",
      issue: (
        <>
          <code>search_stays</code> comes back empty. In the trace, <code>GET /v2/search</code>{" "}
          times out after 10 s and the agent plans the trip without stays.
        </>
      ),
    },
  },
  {
    by: "leo",
    text: ["Assembly steps read well. ", { mention: "Sam" }, " can we ship this as an example?"],
    session: "I just bought an IKEA KALLAX. Can you walk me through it?",
    when: "20h ago",
  },
  {
    by: "maya",
    text: [
      { mention: "Sam" },
      " the Netflix numbers look off here, can you check the 5-year return?",
    ],
    session: "Compare stock growth of MAANG over five years",
    when: "20h ago",
    fix: {
      name: "MAANG growth",
      id: "ses_b07e5a19",
      issue: (
        <>
          Netflix’s 5-year return looks off. Check the <code>Chart</code> series against the prices
          the tool returned for NFLX.
        </>
      ),
    },
  },
  {
    by: "sam",
    text: [
      "The refunds chart counts store credit twice. ",
      { mention: "Maya" },
      " query or render?",
    ],
    session: "Compare refunds by channel this month",
    when: "1d ago",
  },
  {
    by: "priya",
    text: [
      "Lovely plan. ",
      { mention: "Leo" },
      " the kid-friendly tags on each stop are a nice touch.",
    ],
    session: "A weekend in Lisbon with two kids",
    when: "1d ago",
  },
  {
    by: "leo",
    text: [
      "The map card failed twice before it rendered. ",
      { mention: "Priya" },
      " same as Hakone?",
    ],
    session: "travel to japan",
    when: "2d ago",
  },
  {
    by: "maya",
    text: ["Kyoto day plan is spot on. ", { mention: "Sam" }, " can we add it to the eval set?"],
    session: "Four days in Kyoto",
    when: "2d ago",
  },
  {
    by: "priya",
    text: ["Prague and Vienna swap days halfway through. ", { mention: "Leo" }, " can you look?"],
    session: "A five days in hungary austria czech republic",
    when: "3d ago",
  },
  {
    by: "sam",
    text: ["Two retries before the plan rendered. ", { mention: "Maya" }, " worth a look."],
    session: "china beijing",
    when: "3d ago",
  },
];

/* The coding agents "Fix with agent" hands the prompt to, as the
   reliability page's popover lists them, each in its own colour: Claude's
   orange (the mark the hero's agent button uses), Cursor and OpenAI in
   their ink, which flips to white on dark. `wide` marks a logo drawn
   inside a padded square, so it draws a size up to match the others. */
const AGENTS = [
  { name: "Claude Code", logo: "https://cdn.simpleicons.org/claude" },
  { name: "Cursor", logo: "/brand-icons/cursor.svg", ink: true },
  { name: "Codex", logo: "/brand-icons/openai.svg", ink: true, wide: true },
];

/* "Fix with agent", pressed while its prompt is open. */
function FixButton({ pressed }: { pressed: boolean }) {
  return (
    <span className={styles.primary} data-pressed={pressed || undefined}>
      <Bot />
      Fix with agent
    </span>
  );
}

/* What "Fix with agent" opens: a modal in the middle of the screen, which
   dims behind it. Its title and close; the agent; the prompt it gets (the
   picked notes, each with its session and what the trace shows, then how
   to check the fix), fading out; the sessions attached; and the one
   action, copy. The reliability page's popover, as a dialog. `timed`
   holds it back a moment, for the hero, where the button is pressed first. */
export function FixPrompt({ timed = false }: { timed?: boolean }) {
  const picked = NOTES.filter((note) => note.fix);
  return (
    <div
      className={`${styles.view} ${styles.overlay} ${styles.fixLayer}`}
      data-timed={timed || undefined}
    >
      <span className={styles.scrim} />
      <div className={styles.modal}>
        <div className={styles.modalHead}>
          <span className={styles.modalTitle}>Fix with agent</span>
          <Icon>
            <X />
          </Icon>
        </div>
        <span className={styles.agents}>
          {AGENTS.map((agent, i) => (
            <span key={agent.name} data-active={i === 0 || undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={agent.logo}
                alt=""
                data-ink={agent.ink || undefined}
                data-wide={agent.wide || undefined}
              />
              {agent.name}
            </span>
          ))}
        </span>
        <div className={styles.prompt}>
          {/* The prompt runs on past the box and fades out: each issue
              with its session, what was seen and what the trace shows,
              then how to check the fix. */}
          <div className={styles.promptText}>
            <span>
              Fix the {picked.length} issues my team annotated in OpenUI Observability. Their
              sessions, with messages and traces, are attached.
            </span>
            <ol>
              {picked.map((note) => (
                <li key={note.session}>
                  <b>{note.fix?.name}</b> <code>{note.fix?.id}</code>
                  <span>{note.fix?.issue}</span>
                </li>
              ))}
            </ol>
            <span>For each, find the cause, fix it, then replay the session to confirm.</span>
          </div>
        </div>
        {/* What goes with the prompt: each picked note's session, with its
            messages and traces. */}
        <div className={styles.context}>
          <span>Attached context</span>
          <span className={styles.contextChip}>
            <Paperclip />
            {picked.length} sessions
          </span>
        </div>
        <div className={styles.modalFoot}>
          <span className={styles.hint}>Paste it into Claude Code</span>
          <span className={styles.copy}>
            <Copy />
            Copy prompt
          </span>
        </div>
      </div>
    </div>
  );
}

/* A row's checkbox, in ink when picked; the header's shows some picked. */
function Pick({ state }: { state?: "on" | "some" }) {
  return (
    <span className={styles.pick} data-state={state}>
      {state === "on" ? <Check /> : state === "some" ? <Minus /> : null}
    </span>
  );
}

/* `fix` is the page set up to hand notes to a coding agent: three picked
   and "Fix with agent" in the header, "open" with its prompt showing. The
   list fades out at the bottom, where it runs past the window. In the
   console the prompt opens over the whole screen, so the console draws it
   (FixPrompt) rather than the page. */
export function AnnotationsView({
  inConsole = false,
  fix,
}: {
  inConsole?: boolean;
  fix?: "ready" | "open";
}) {
  return (
    <>
      <div
        className={`${styles.view} ${inConsole ? styles.inConsole : ""} ${fix ? styles.fadeRows : ""}`}
      >
        <Top
          title="Annotations"
          action={fix ? <FixButton pressed={fix === "open"} /> : undefined}
        />
        <div className={`${styles.table} ${styles.notes}`} data-pick={fix ? "true" : undefined}>
          <div className={styles.head}>
            {fix ? <Pick state="some" /> : null}
            <span className={styles.stat}>
              <span>Annotation</span>
            </span>
            <span className={styles.stat} data-col="session">
              <span>Session</span>
            </span>
            <span className={styles.stat}>
              <span>Created</span>
            </span>
          </div>
          {NOTES.map((note) => {
            const person = PEOPLE[note.by];
            return (
              <div key={`${note.by}-${note.session}`} className={styles.row}>
                {fix ? <Pick state={note.fix ? "on" : undefined} /> : null}
                <span className={styles.note}>
                  <i className={styles.avatar} data-tone={person.tone}>
                    {person.name[0]}
                  </i>
                  <b>{person.name}:</b>
                  <span className={styles.noteText}>
                    {note.text.map((part, i) =>
                      typeof part === "string" ? (
                        part
                      ) : (
                        <span key={i} className={styles.mention}>
                          @{part.mention}
                        </span>
                      ),
                    )}
                  </span>
                </span>
                <span className={styles.titleCell} data-col="session">
                  <MessageSquare />
                  <u>{note.session}</u>
                </span>
                <span className={styles.when}>{note.when}</span>
              </div>
            );
          })}
        </div>
      </div>
      {fix === "open" && !inConsole ? <FixPrompt /> : null}
    </>
  );
}
