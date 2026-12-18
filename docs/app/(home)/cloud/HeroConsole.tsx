"use client";

import {
  Activity,
  ArrowDownWideNarrow,
  ArrowUp,
  Blocks,
  Bot,
  Bug,
  ChartColumn,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileCode,
  Gauge,
  House,
  KeyRound,
  LayoutGrid,
  MessageSquareText,
  MessagesSquare,
  Pause,
  Play,
  ReceiptText,
  Settings,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import { type ComponentType, type CSSProperties, useState } from "react";
import { FadedDither } from "../components/FadedDither/FadedDither";
import tabStyles from "../components/StreamingComparison/StreamingComparison.module.css";
import dash from "../dashboards/DashboardHero.module.css";
import story from "../dashboards/DashboardStory.module.css";
import { type ErrorsFilter, ErrorsNav } from "./ErrorsNav";
import gatewayStyles from "./gateway/page.module.css";
import styles from "./HeroConsole.module.css";
import { MonitorDashboard } from "./MonitorDashboard";
import { MonitorEvents } from "./MonitorEvents";

/* The hero: the OpenUI Cloud console in the dashboards hero's device, on
   one tab at a time, in the order the page tells it. Monitor finds the
   errors, Autofix repairs most of them as they stream, Debug takes what it
   couldn't fix and the cause behind the ones it did. Every count on the
   three tabs comes from the same 3,382 errors in 30 days. */

const STEPS = [
  {
    id: "monitor",
    label: "Monitor",
    icon: Activity,
    lead: "Every generation, validated as it renders in production",
    point: "Monitor every error",
  },
  {
    id: "autofix",
    label: "Autofix",
    icon: Wrench,
    lead: "Broken output, repaired as it streams",
    point: "Autofix as they stream",
  },
  {
    id: "debug",
    label: "Debug",
    icon: Bug,
    lead: "What Autofix couldn’t fix, and why the rest broke",
    point: "Debug the underlying issues",
  },
] as const;

type StepId = (typeof STEPS)[number]["id"];

/* ---------- The numbers the Debug view shares with the page ---------- */

const ERRORS = 3_382;
const FIXED = 2_153;
const UNFIXED = ERRORS - FIXED;

const n = (value: number) => value.toLocaleString("en-US");

/* The five errors behind every count: how many, and how many Autofix fixed.
   They sum to ERRORS and FIXED. */
const ISSUES = [
  {
    code: "unknown-component",
    message: "PhotoGallery isn’t in your library",
    cause: "Prompt still uses PhotoGallery",
    fix: "Swap PhotoGallery for Carousel in your prompt",
    total: 1_236,
    fixed: 1_226,
  },
  {
    code: "truncated-stream",
    message: "Stream ended mid-statement",
    cause: "Long trips run past max_tokens",
    fix: "Raise max_tokens for long itineraries",
    total: 1_208,
    fixed: 0,
  },
  {
    code: "missing-prop",
    message: "Card is missing its required title",
    cause: "Cards lose their title with no name",
    fix: "Fall back to the city when a hotel has no name",
    total: 452,
    fixed: 447,
  },
  {
    code: "type-mismatch",
    message: "BarChart data is a string, not numbers",
    cause: "Chart values arrive as strings",
    fix: "Send chart values as numbers",
    total: 280,
    fixed: 277,
  },
  {
    code: "orphaned",
    message: "f1, f2 defined but never placed",
    cause: "Filters declared but never placed",
    fix: "Place declared filters in the layout",
    total: 206,
    fixed: 203,
  },
];

/* The open fix's evidence: each a figure and what it shows. */
const EVIDENCE = [
  { value: "1,186 of 1,236", label: "had line 19 in context" },
  { value: "Nov 12", label: "began when v2.4 shipped" },
  { value: "3 of 3", label: "models, evenly" },
];

/* The Debug view's filters, which sit in the Errors header beside the
   range: everything, what Autofix couldn't fix, and what it fixed. */
const DEBUG_FILTERS: ErrorsFilter[] = [
  { label: "All", count: String(ISSUES.length) },
  { label: "Unfixed", count: n(UNFIXED), tone: "error" },
  { label: "Autofixed", count: n(FIXED), tone: "ok" },
];

/* ---------- Pieces ---------- */

function Code({ children }: { children: string }) {
  return <code className={styles.code}>{children}</code>;
}

function Split({ fixed, total }: { fixed: number; total: number }) {
  return (
    <span className={styles.split}>
      {fixed ? <i data-tone="ok" style={{ flexGrow: fixed }} /> : null}
      <i data-tone="error" style={{ flexGrow: total - fixed }} />
    </span>
  );
}

/* The Debug view, solution first: on the left the fixes, the one that
   closes the most errors first; on the right the open one, with what to do
   on top, then an AI summary of why, the evidence, and the change itself. */
function Debug() {
  const open = ISSUES[0];
  return (
    <>
      <div className={styles.debug}>
        <div className={`${styles.card} ${styles.issues}`}>
          {/* The list's title, and how it's ordered: most errors first. */}
          <div className={styles.listHead}>
            <span className={styles.listTitle}>Suggested fixes</span>
            <span className={styles.sort}>
              <ArrowDownWideNarrow />
              Most errors
              <ChevronDown />
            </span>
          </div>
          {ISSUES.map((issue, i) => (
            <div key={issue.code} className={styles.issue} data-open={i === 0}>
              <span className={styles.issueCause}>{issue.fix}</span>
              <span className={styles.issueMeta}>
                <Code>{issue.code}</Code>
                {n(issue.total)} errors
              </span>
            </div>
          ))}
        </div>

        <div className={`${styles.card} ${styles.detail}`}>
          {/* The head: the fix, what it acts on and how much, and the one
              action. */}
          <div className={styles.detailHead}>
            <div className={styles.detailHeading}>
              <span className={styles.detailTitle}>{open.fix}</span>
              <span className={styles.detailMeta}>
                <Code>{open.code}</Code>
                <span className={styles.trend}>
                  <ArrowUp />
                  Rising
                </span>
              </span>
            </div>
            <span className={styles.button} data-primary="true">
              <Bot />
              Fix with agent
            </span>
          </div>

          {/* The fix's views: Overview open, the rest with their counts. */}
          <div className={styles.detailTabs}>
            <span data-active="true">Overview</span>
            <span>
              Events <i>{n(open.total)}</i>
            </span>
            <span>
              Sessions <i>{n(open.total - open.fixed)}</i>
            </span>
            <span>Activity</span>
          </div>

          {/* What users saw, then why, with the figure that shows it. */}
          <div className={styles.summary}>
            <span className={styles.summaryHead}>
              <Sparkles />
              AI summary
            </span>
            <p>
              Users saw hotel cards with an empty gallery. Your system prompt still shows
              PhotoGallery in an example, but v2.4 removed it from your library. Autofix swapped in
              Carousel {n(open.fixed)} times; {n(open.total - open.fixed)} broken cards reached
              users.
            </p>
          </div>

          {/* How much it costs: the count and its share, then how much of it
              Autofix caught and how much reached users. */}
          <section className={styles.section}>
            <span className={styles.label}>Impact</span>
            <div className={styles.impact}>
              <span className={styles.impactHead}>
                <span>
                  <b>{n(open.total)}</b> failed · {((open.total / 48_320) * 100).toFixed(1)}% of
                  requests · since Nov 12
                </span>
                <span className={styles.impactKey}>
                  <span>
                    <i data-tone="ok" />
                    {n(open.fixed)} fixed by Autofix
                  </span>
                  <span>
                    <i data-tone="error" />
                    {n(open.total - open.fixed)} reached users
                  </span>
                </span>
              </span>
              <Split fixed={open.fixed} total={open.total} />
            </div>
          </section>

          {/* Why we think so: three figures in one strip. */}
          <section className={styles.section}>
            <span className={styles.label}>Evidence</span>
            <div className={styles.evidence}>
              {EVIDENCE.map((e) => (
                <span key={e.label}>
                  <b>{e.value}</b>
                  {e.label}
                </span>
              ))}
            </div>
          </section>

          {/* The change: the prompt's example, line for line. */}
          <section className={styles.section}>
            <span className={styles.label}>Fix</span>
            <div className={styles.frame}>
              <span className={styles.frameHead}>
                <FileCode />
                prompts/hotel-search.md
              </span>
              <pre>
                <span>
                  <em>18</em>Show each hotel as a Card with its name.
                </span>
                <span data-line="removed">
                  <em>19</em>Put a PhotoGallery(images) above the card.
                </span>
                <span data-line="added">
                  <em>19</em>Put a Carousel(images) above the card.
                </span>
                <span>
                  <em>20</em>Keep prices in the card’s footer.
                </span>
              </pre>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

/* The sidebar, in hairline-split groups without labels: Home, the app's
   pages with Errors open, billing, then the organization. */
/* The console's sidebar, shared with the Observability hero. */
export const NAV: ([ComponentType, string] | null)[] = [
  [House, "Home"],
  null,
  [ChartColumn, "Activity"],
  [Activity, "Errors"],
  [MessagesSquare, "Sessions"],
  [MessageSquareText, "Annotations"],
  null,
  [CreditCard, "Credits"],
  [Gauge, "Limits"],
  [Blocks, "BYOK"],
  [ReceiptText, "Plans & billing"],
  null,
  [Settings, "Organization"],
  [KeyRound, "API keys"],
  [LayoutGrid, "Apps"],
  [Users, "Members"],
];

const PANELS: Partial<Record<StepId, ComponentType>> = {
  debug: Debug,
};

/* ---------- The stage ---------- */

export function HeroConsole() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const step = STEPS[active];
  const Panel = PANELS[step.id];
  const go = (index: number) => setActive(index);
  return (
    <div
      className={`${tabStyles.tabsHost} ${styles.host}`}
      style={{ "--step-play": paused ? "paused" : "running" } as CSSProperties}
    >
      <div className={styles.stageWrap}>
        <div
          className={`${gatewayStyles.heroArtSpace} ${dash.stage} ${styles.stage}`}
          role="img"
          aria-label={`The OpenUI Cloud console on its ${step.label} tab: ${step.lead.toLowerCase()}`}
        >
          <FadedDither band="light" className={`${gatewayStyles.heroShader} ${styles.shader}`} />
          <div className={gatewayStyles.heroArtwork}>
            <div className={`${dash.scene} ${styles.scene}`} aria-hidden="true">
              <div className={`${dash.device} ${styles.device}`}>
                <div className={`${dash.screen} ${styles.console}`}>
                  <aside className={styles.side}>
                    {/* The console's own header: Shiro and the app's name. */}
                    <span className={styles.brand}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/shiro-logo.svg" alt="" />
                      <span className={styles.switcher}>My AI app</span>
                    </span>
                    <nav className={styles.nav}>
                      {NAV.map((item, i) =>
                        item ? (
                          <span
                            key={item[1]}
                            className={styles.navItem}
                            data-active={item[1] === "Errors"}
                          >
                            {(() => {
                              const Icon = item[0];
                              return <Icon />;
                            })()}
                            {item[1]}
                          </span>
                        ) : (
                          <span key={`rule-${i}`} className={styles.navRule} />
                        ),
                      )}
                    </nav>
                  </aside>
                  {/* Monitor is the Monitor Dashboard card's events view and
                      Autofix the Autofix SDK card's dashboard; Debug is drawn
                      here. */}
                  <div className={styles.main}>
                    <ErrorsNav
                      active={active}
                      filters={step.id === "debug" ? DEBUG_FILTERS : undefined}
                      className={styles.errorsNav}
                    />
                    {step.id === "monitor" ? (
                      <div key={step.id} className={styles.embed}>
                        <MonitorEvents bare />
                      </div>
                    ) : step.id === "autofix" ? (
                      <div key={step.id} className={styles.embed}>
                        <MonitorDashboard bare />
                      </div>
                    ) : (
                      <div key={step.id} className={styles.body}>
                        {Panel ? <Panel /> : null}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <button
          type="button"
          className={`${tabStyles.playToggle} ${dash.playToggle}`}
          aria-label={paused ? "Resume rotating the steps" : "Stop rotating the steps"}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? (
            <Play size={12} strokeWidth={0} fill="currentColor" aria-hidden="true" />
          ) : (
            <Pause size={12} strokeWidth={0} fill="currentColor" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* The dashboards page's step strip: one point per tab, each under a
          progress rule that runs while its tab is open and moves the console
          on when it fills. Phones show the open point under three segments. */}
      <span className={`${story.stepSegs} ${styles.segs}`} aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s.id} className={story.stepSeg}>
            {i < active ? <span className={styles.done} /> : null}
            {i === active ? <span key={`seg-${active}`} className={styles.run} /> : null}
          </span>
        ))}
      </span>
      <ol className={`${story.points} ${styles.points}`}>
        {STEPS.map((s, i) => (
          <li key={s.id} className={story.point} data-active={i === active || undefined}>
            <button
              type="button"
              className={story.pointButton}
              aria-current={i === active ? "step" : undefined}
              onClick={() => go(i)}
            >
              <span className={story.track} aria-hidden="true">
                {i === active ? (
                  <span
                    key={`fill-${active}`}
                    className={`${story.fill} ${styles.run}`}
                    onAnimationEnd={() => go((i + 1) % STEPS.length)}
                  />
                ) : null}
              </span>
              <span className={styles.pointRow}>
                <s.icon
                  className={`${story.pointIcon} ${styles.pointIcon}`}
                  size={20}
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
                <span className={`${story.pointTitle} ${styles.pointTitle}`}>{s.point}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      {/* Phones show one step at a time; these step through them, as on
          the Dashboards page. */}
      <div className={story.stepNav}>
        <button
          type="button"
          className={story.stepNavButton}
          aria-label="Previous step"
          onClick={() => go((active + STEPS.length - 1) % STEPS.length)}
        >
          <ChevronLeft size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={story.stepNavButton}
          aria-label="Next step"
          onClick={() => go((active + 1) % STEPS.length)}
        >
          <ChevronRight size={16} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* The Debug tab on its own, for the Debug section's card: the console's
   main column without the sidebar, set a size down. */
export function DebugBoard() {
  return (
    <div className={`${styles.console} ${styles.board}`}>
      <div className={styles.main}>
        <ErrorsNav active={2} filters={DEBUG_FILTERS} className={styles.errorsNav} />
        <div className={styles.body}>
          <Debug />
        </div>
      </div>
    </div>
  );
}
