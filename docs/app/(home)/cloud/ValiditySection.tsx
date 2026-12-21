import { Mark } from "@/components/charts/primitives";
import { BRIEFS, completionMean, FORMATS, MODELS, production } from "@/lib/benchmark-data";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { Minus } from "lucide-react";
import type { CSSProperties } from "react";
import { BevelButton } from "../components/Button/BevelButton";
import landing from "../components/ProductLanding.module.css";
import { Reveal } from "./Reveal";
import styles from "./ValiditySection.module.css";

/* One point in two halves, straight under the hero: the format a reader
   already uses is the most reliable, and everyday changes still break it. The
   cards share one anatomy (headline, a label, three rows' height of content,
   a button) so they read as a pair. Figures come from the benchmark data, so they
   agree with /benchmarks. */

const formats = FORMATS.map((format) => ({ ...format, validity: completionMean(format.id) }));

/* Everyday changes that can break renders, even the ones meant to improve
   things, each tied to how it breaks. More than the box shows: the list fades
   out to say it keeps going. The first three are the changes the hero
   illustration marks. */
/* Each line, with only the thing that changed in bold. */
const CHANGES = [
  { before: "A new ", key: "model", after: " breaks what used to work." },
  { before: "A ", key: "component", after: " update breaks old output." },
  { before: "Models can generate invalid ", key: "references", after: "." },
  { before: "Incomplete ", key: "responses", after: " can break renders." },
  { before: "A reworded ", key: "prompt", after: " adds new errors." },
  { before: "", key: "Provider", after: " updates change behavior overnight." },
  { before: "New user ", key: "requests", after: " hit untested layouts." },
];

/* The card's one action, the page's secondary button, left-aligned at the
   foot. */
function Foot({ href, label }: { href: string; label: string }) {
  return (
    <div className={styles.foot}>
      <BevelButton
        href={href}
        variant="secondary"
        label={label}
        badge={<ArrowRight size={16} weight="bold" />}
      />
    </div>
  );
}

export function ValiditySection() {
  return (
    <section className={landing.statementBand} aria-label="How reliable OpenUI is">
      <Reveal className={styles.pair}>
        <article className={styles.card} aria-labelledby="cloud-format-title">
          <h2 id="cloud-format-title" className={styles.title}>
            You’re already on the most reliable format.
          </h2>
          <p className={styles.kicker}>
            Valid renders across {BRIEFS} briefs and {MODELS.length} models
          </p>
          <ul className={styles.rows}>
            {formats.map((format, i) => (
              <li
                key={format.id}
                className={styles.row}
                data-format={format.id}
                style={{ "--i": i } as CSSProperties}
              >
                <span className={styles.name}>
                  <span className={styles.chip} title={format.vendor} data-mark={format.mark}>
                    <Mark id={format.mark} />
                  </span>
                  {format.label}
                </span>
                <span className={styles.value}>{format.validity.toFixed(1)}%</span>
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.fill} style={{ width: `${format.validity}%` }} />
                </span>
              </li>
            ))}
          </ul>
          <Foot href="/benchmarks?view=formats" label="View benchmarks" />
        </article>

        <article className={styles.card} aria-labelledby="cloud-immune-title">
          <h2 id="cloud-immune-title" className={styles.title}>
            But production brings new challenges.
          </h2>
          <p className={styles.kicker}>
            <span>
              Countless reasons why <span className={styles.danger}>{production.triggerRate}%</span>{" "}
              of renders could fail
            </span>
          </p>
          <ul className={styles.changes}>
            {CHANGES.map((change, i) => (
              <li key={change.key} className={styles.change} style={{ "--i": i } as CSSProperties}>
                <span className={styles.alert} aria-hidden="true">
                  <Minus size={10} strokeWidth={3.5} />
                </span>
                <span>
                  {change.before}
                  <b>{change.key}</b>
                  {change.after}
                </span>
              </li>
            ))}
          </ul>
          <Foot href="/docs/openui-lang/reliability" label="Reliability guide" />
        </article>
      </Reveal>
    </section>
  );
}
