import { Gift } from "@phosphor-icons/react/dist/ssr";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { BevelButton } from "../components/Button/BevelButton";
import { DashboardCodeScreen } from "./DashboardCodeScreen";
import styles from "./DashboardForkCards.module.css";
import { OpenDashboardsScreen } from "./OpenDashboardsScreen";

type Path = {
  id: string;
  chip: string;
  /* A green chip beside the first, for an offer. */
  offer?: string;
  title: string;
  description: string;
  cta: { label: string; href: string; external: boolean };
  screen: ReactNode;
};

/* Two ways in, right under the logo strip: build dashboards into your own
   product with the API, or use the ready-made Open Dashboards app. */
const PATHS: Path[] = [
  {
    id: "api",
    chip: "API",
    title: "Add to your own product",
    description:
      "Generate live dashboards inside your app, built with your components and model, on your data, APIs and tools.",
    cta: { label: "Read setup docs", href: "/docs/dashboards/quickstart", external: false },
    screen: <DashboardCodeScreen />,
  },
  {
    id: "app",
    chip: "App",
    offer: "Try for free",
    title: "Use the ready-made app",
    description:
      "Connect your data and ask in plain language. Get a live dashboard you can share with your team.",
    cta: { label: "Try Open Dashboards", href: "https://opendashboards.com", external: true },
    screen: <OpenDashboardsScreen />,
  },
];

/* Each card is one link. Its button is only the link's label, drawn as a
   button: hidden at rest, it rises in at the bottom centre on hover or focus
   while the card grows a little. On touch screens it always shows. */
export function DashboardForkCards() {
  return (
    <div className={styles.fork}>
      {PATHS.map((path) => (
        <a
          key={path.id}
          href={path.cta.href}
          className={styles.card}
          {...(path.cta.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          <div className={styles.body}>
            <div className={styles.copy}>
              <span className={styles.chips}>
                <span className={styles.chip}>{path.chip}</span>
                {path.offer && (
                  <span className={`${styles.chip} ${styles.offer}`}>
                    {/* The observability hero's gift. */}
                    <Gift aria-hidden="true" size={14} weight="bold" />
                    {path.offer}
                  </span>
                )}
              </span>
              <p className={styles.title}>{path.title}</p>
              <p className={styles.description}>{path.description}</p>
            </div>
          </div>
          {/* Pictures only: kept out of the link's name, which is the copy and
              the button label. */}
          <div className={styles.media} aria-hidden="true">
            <div className={styles.frame}>{path.screen}</div>
          </div>
          <BevelButton
            variant="primary"
            label={path.cta.label}
            badge={
              path.cta.external ? (
                <ArrowUpRight size={16} strokeWidth={2.25} />
              ) : (
                <ArrowRight size={16} strokeWidth={2.25} />
              )
            }
            className={styles.cta}
          />
        </a>
      ))}
    </div>
  );
}
