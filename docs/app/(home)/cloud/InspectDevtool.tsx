import { Bug, ChevronDown, Copy, X } from "lucide-react";
import styles from "./InspectDevtool.module.css";

/* A still of the Inspect DevTool for the DevTool banner: a whole screen,
   zoomed out and empty, with the launcher in its bottom-right corner, red
   with the count of errors it caught, and the one event that failed open
   above it. The banner clips the screen from above. */

const ERRORS = [
  {
    code: "validator / unknown-component",
    message: "PhotoGallery isn’t in your component library",
    hint: "Add it to the library, or let Autofix swap in a registered component.",
  },
  {
    code: "validator / missing-prop",
    message: "Card is missing its required title",
  },
];

export function InspectDevtool() {
  return (
    <div className={styles.shell}>
      <div className={styles.screen}>
        {/* The app under the DevTool, in grey blocks: a chat app's history
            down the side, its main area left empty. */}
        <div className={styles.app} aria-hidden="true">
          <div className={styles.appSide}>
            <span className={styles.appNew} />
            {[78, 62, 86, 54, 70, 46].map((w) => (
              <span key={w} className={styles.line} style={{ width: `${w}%` }} />
            ))}
          </div>
          <div className={styles.appMain} />
        </div>

        {/* The one event, open above the launcher: the stream that failed
            to render. */}
        <div className={styles.event}>
          <div className={styles.eventHead}>
            <span className={styles.status}>
              <X size={11} strokeWidth={2.5} />
            </span>
            <span className={styles.eventName}>OpenUI Lang stream</span>
            <span className={styles.time}>3:25:43 pm</span>
            <ChevronDown size={14} className={styles.chevron} />
          </div>
          <span className={styles.eventMeta}>
            4 statements <b>{ERRORS.length} errors</b>
          </span>
          <div className={styles.detail}>
            <span className={styles.detailLabel}>Errors ({ERRORS.length})</span>
            {ERRORS.map((error) => (
              <div key={error.code} className={styles.error}>
                <code>{error.code}</code>
                <span>{error.message}</span>
                {error.hint ? <em>{error.hint}</em> : null}
              </div>
            ))}
            <code className={styles.source}>
              <span>gallery = PhotoGallery(marais_suite)</span>
              <span>card = Card(gallery)</span>
            </code>
            <span className={styles.actions}>
              <span>
                <Bug size={12} />
                Debug
              </span>
              <span>
                <Copy size={12} />
                Copy
              </span>
            </span>
          </div>
        </div>

        {/* The launcher: a red button in the corner, the count on it. */}
        <span className={styles.launcher}>{ERRORS.length} errors</span>
      </div>
    </div>
  );
}
