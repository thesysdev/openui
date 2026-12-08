"use client";

import {
  Bot,
  ChevronLeft,
  ChevronRight,
  MessageSquareText,
  MessagesSquare,
  Pause,
  Play,
  Waypoints,
} from "lucide-react";
import { type CSSProperties, useState } from "react";
import { FadedDither } from "../../components/FadedDither/FadedDither";
import tabStyles from "../../components/StreamingComparison/StreamingComparison.module.css";
import dash from "../../dashboards/DashboardHero.module.css";
import story from "../../dashboards/DashboardStory.module.css";
import gatewayStyles from "../gateway/page.module.css";
import { NAV } from "../HeroConsole";
import shell from "../HeroConsole.module.css";
import styles from "./ObservabilityConsole.module.css";
import { AnnotateView, AnnotationsView, FixPrompt, SessionsView, TraceDrawer } from "./views";

/* The hero: the reliability page's console, the same device and the same
   My AI app sidebar, open on the observability pages in the order this
   page tells them. Sessions lists every conversation; the open one gets a
   note with a teammate tagged; then its trace slides in over the whole
   screen as a drawer, the model call behind the answer. Those three are
   the same Egypt trip session, and the second and third the same screen,
   so only the drawer moves between them. Last, the team's notes, that one
   among them, go to their coding agents from the Annotations page: "Fix
   with agent" is pressed as it lands, and its prompt opens in the middle
   of the screen right after. */

const STEPS = [
  {
    id: "sessions",
    nav: "Sessions",
    icon: MessagesSquare,
    lead: "Every conversation your users had, in one list",
    point: "Observe sessions",
    screen: "sessions",
  },
  {
    id: "annotate",
    nav: "Sessions",
    icon: MessageSquareText,
    lead: "A note on one answer, with a teammate tagged",
    point: "Annotate collaboratively",
    screen: "session",
  },
  {
    id: "trace",
    nav: "Sessions",
    icon: Waypoints,
    lead: "The model call behind one answer, step by step",
    point: "Investigate with traces",
    screen: "session",
  },
  {
    id: "fix",
    nav: "Annotations",
    icon: Bot,
    lead: "The team’s notes, handed to their coding agents",
    point: "Fix with agents",
    screen: "annotations",
  },
] as const;

export function ObservabilityConsole() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const step = STEPS[active];
  const go = (index: number) => setActive(index);
  return (
    <div
      className={`${tabStyles.tabsHost} ${shell.host}`}
      style={{ "--step-play": paused ? "paused" : "running" } as CSSProperties}
    >
      <div className={shell.stageWrap}>
        <div
          className={`${gatewayStyles.heroArtSpace} ${dash.stage} ${shell.stage}`}
          role="img"
          aria-label={`The OpenUI Console on its ${step.nav} page: ${step.lead.toLowerCase()}`}
        >
          <FadedDither band="light" className={`${gatewayStyles.heroShader} ${shell.shader}`} />
          <div className={gatewayStyles.heroArtwork}>
            <div className={`${dash.scene} ${shell.scene}`} aria-hidden="true">
              <div className={`${dash.device} ${shell.device}`}>
                <div className={`${dash.screen} ${shell.console}`}>
                  <aside className={shell.side}>
                    {/* The console's own header: Shiro and the app's name. */}
                    <span className={shell.brand}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/shiro-logo.svg" alt="" />
                      <span className={shell.switcher}>My AI app</span>
                    </span>
                    <nav className={shell.nav}>
                      {NAV.map((item, i) => {
                        if (!item) return <span key={`rule-${i}`} className={shell.navRule} />;
                        const [Icon, label] = item;
                        return (
                          <span
                            key={label}
                            className={shell.navItem}
                            data-active={label === step.nav}
                          >
                            <Icon />
                            {label}
                          </span>
                        );
                      })}
                    </nav>
                  </aside>
                  {/* Each page draws its own header, so it fills the main
                      column edge to edge. Keyed by screen, so the trace
                      step keeps the session and only adds its drawer. */}
                  <div className={shell.main}>
                    <div key={step.screen} className={styles.page}>
                      {step.screen === "sessions" ? (
                        <SessionsView inConsole />
                      ) : step.screen === "annotations" ? (
                        <AnnotationsView inConsole fix="open" />
                      ) : (
                        <AnnotateView inConsole />
                      )}
                    </div>
                  </div>
                  {/* The trace, and the fix prompt, open over the whole
                      screen, sidebar too. */}
                  {step.id === "trace" ? (
                    <div className={styles.overlay}>
                      <TraceDrawer />
                    </div>
                  ) : null}
                  {step.id === "fix" ? (
                    <div className={styles.overlay}>
                      <FixPrompt timed />
                    </div>
                  ) : null}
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

      {/* The dashboards page's step strip: one point per page, each under a
          progress rule that runs while its page is open and moves the
          console on when it fills. Phones show the open point under its
          segments. */}
      <span className={`${story.stepSegs} ${shell.segs}`} aria-hidden="true">
        {STEPS.map((s, i) => (
          <span key={s.id} className={story.stepSeg}>
            {i < active ? <span className={shell.done} /> : null}
            {i === active ? <span key={`seg-${active}`} className={shell.run} /> : null}
          </span>
        ))}
      </span>
      <ol className={`${story.points} ${shell.points} ${styles.points}`}>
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
                    className={`${story.fill} ${shell.run}`}
                    onAnimationEnd={() => go((i + 1) % STEPS.length)}
                  />
                ) : null}
              </span>
              <span className={shell.pointRow}>
                <s.icon
                  className={`${story.pointIcon} ${shell.pointIcon}`}
                  size={20}
                  strokeWidth={2.25}
                  aria-hidden="true"
                />
                <span className={`${story.pointTitle} ${shell.pointTitle}`}>{s.point}</span>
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
