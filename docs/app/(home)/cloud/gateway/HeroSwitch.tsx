import { BaseUrlLine } from "./BaseUrlLine";
import { tokens } from "./Code";
import styles from "./landing.module.css";
import type { ModelStats } from "./model-stats";

/* The hero's picture, on the Reliability hero's stage: the integration as
   a code window in the middle, running off the bottom edge, its base URL
   switching to Gateway; behind it, a few of the labs that one line
   reaches. The code takes an editor's colours; the changing URL reads as a diff. */

/* Two spotlights: a faint dot grid over the whole stage, and under it rows
   of the labs' marks that show only where either light passes. The marks
   run left as a marquee, the dots with them, and the two lights wander the
   stage on their own loops, so marks surface and sink a few at a time.
   Each row holds its marks twice, so the track loops without a seam. */
const LABS = [
  "openai",
  "anthropic",
  "gemini",
  "meta",
  "mistral",
  "deepseek",
  "xai",
  "qwen",
  "nvidia",
  "microsoft",
  "perplexity",
  "cohere",
  "minimax",
  "zai",
  "moonshot",
  "ibm",
  "tencent",
  "bytedance",
  "reka",
  "upstage",
  "liquid",
  "arcee",
  "inception",
  "nousresearch",
  "stepfun",
  "xiaomimimo",
  "poolside",
  "sakana",
  "gemma",
  "nova",
  "antgroup",
  "aionlabs",
];
const ROWS = 9;
const COLS = 20;

// The bar icon's marks: six labs, two seconds each.
const CYCLE = ["openai", "anthropic", "gemini", "meta", "mistral", "deepseek"];

const BEFORE = ['import OpenAI from "openai";', "", "const client = new OpenAI({"];
const KEY = ["  apiKey: process.env.THESYS_API_KEY,"];
const AFTER = [
  "});",
  "",
  "const stream = await client.chat.completions.create({",
  '  model: "anthropic/claude-sonnet-5.5",',
  "  messages,",
  "  stream: true,",
  "});",
];

function Lines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => (
    <span key={i} className={styles.codeLine}>
      <span className={styles.codeSign} aria-hidden="true" />
      {tokens(line)}
      {"\n"}
    </span>
  ));
}

export function HeroSwitch({ stats }: { stats: ModelStats | null }) {
  return (
    <div className={styles.heroStage}>
      <div className={styles.dotGrid} aria-hidden="true" />
      <div className={styles.spot} aria-hidden="true">
        <div className={styles.spotTrack}>
          {Array.from({ length: ROWS }, (_, r) => {
            const row = Array.from(
              { length: COLS },
              (_, c) => LABS[(r * 11 + c * 7) % LABS.length],
            );
            return (
              <div key={r} className={styles.spotRow}>
                {[...row, ...row].map((lab, i) => (
                  <span key={i}>
                    <span style={{ maskImage: `url(/brand-icons/models/${lab}.svg)` }} />
                  </span>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      {/* The window in a translucent rim, as a device holds its screen. */}
      <div className={styles.heroRim}>
        <figure className={styles.heroWindow}>
          <figcaption className={styles.codeBar}>
            <span className={styles.barTitle}>
              {/* One tile cycling through the labs' marks, each in turn. */}
              <span className={styles.barIcon} aria-hidden="true">
                {CYCLE.map((lab, i) => (
                  <span
                    key={lab}
                    style={{
                      maskImage: `url(/brand-icons/models/${lab}.svg)`,
                      animationDelay: `${i * 2}s`,
                    }}
                  />
                ))}
              </span>
              Access {stats ? `${stats.models} models` : "hundreds of models"}
            </span>
            <span className={styles.dots} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </figcaption>
          <pre className={`${styles.code} ${styles.heroCode}`}>
            <code>
              <Lines lines={BEFORE} />
              <Lines lines={KEY} />
              <BaseUrlLine />
              <Lines lines={AFTER} />
            </code>
          </pre>
        </figure>
      </div>
    </div>
  );
}
