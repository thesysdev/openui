import { Calendar } from "lucide-react";
import styles from "./ErrorsNav.module.css";

/* The Errors page's header, the same wherever the page shows it (the hero's
   console and each product card): its name, the three views as tabs with
   the open one in a grey fill, and on the right any filters the open view
   has, then the range. Sized in em, so a host sets its scale with one
   font-size. */

const VIEWS = ["Monitor", "Autofix", "Debug"] as const;

/* A view's filter: its label and count, an optional dot of its tone; the
   first is the one on. */
export type ErrorsFilter = { label: string; count: string; tone?: "ok" | "error" };

export function ErrorsNav({
  active,
  filters = [],
  className = "",
}: {
  active: number;
  filters?: ErrorsFilter[];
  className?: string;
}) {
  return (
    <div className={`${styles.nav} ${className}`.trim()}>
      <span className={styles.title}>Errors</span>
      <span className={styles.views}>
        {VIEWS.map((view, i) => (
          <span key={view} data-active={i === active}>
            {view}
          </span>
        ))}
      </span>
      <span className={styles.chips}>
        {filters.map((filter, i) => (
          <span key={filter.label} className={styles.chip} data-active={i === 0}>
            {filter.tone ? <i className={styles.dot} data-tone={filter.tone} /> : null}
            {filter.label}
            <b>{filter.count}</b>
          </span>
        ))}
        <span className={styles.chip}>
          <Calendar />
          Last 30 days
        </span>
      </span>
    </div>
  );
}
