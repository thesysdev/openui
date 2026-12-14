import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { BevelButton } from "../../components/Button/BevelButton";
import fork from "../../dashboards/DashboardForkCards.module.css";
import styles from "./BuiltWith.module.css";
import { IntentScreen, RenderScreen } from "./BuiltWithScreens";

/* Built with: the Dashboards page's pair of cards (DashboardForkCards), one
   per half of the stack. Copy on top, a window cut by the card's bottom
   edge, and the card's link drawn as a button that rises in on hover. Both
   windows (BuiltWithScreens) end on the same input bar: OpenUI renders the
   options above it, Intent-1 looks the typed phrase up. */

const OPENUI_GITHUB = "https://github.com/thesysdev/openui";
const INTENT_SITE = "https://magicx.ai/intent-1";

const CARDS: {
  id: string;
  chip: string;
  title: string;
  description: string;
  cta: { label: string; href: string };
  screen: ReactNode;
}[] = [
  {
    id: "openui",
    chip: "OpenUI",
    title: "Live UI for every step",
    description:
      "Turns each question and result into interactive components from your own design system. Open source.",
    cta: { label: "Visit GitHub", href: OPENUI_GITHUB },
    screen: <RenderScreen />,
  },
  {
    id: "intent",
    chip: "Intent-1",
    title: "Understands intent as you type",
    description:
      "Matches what the person types to what your product can do: its actions, catalogs and user data.",
    cta: { label: "Visit website", href: INTENT_SITE },
    screen: <IntentScreen />,
  },
];

export function BuiltWith() {
  return (
    <div className={`${fork.fork} ${styles.fork}`}>
      {CARDS.map((card) => (
        <a
          key={card.id}
          href={card.cta.href}
          target="_blank"
          rel="noopener noreferrer"
          className={`${fork.card} ${styles.card}`}
        >
          <div className={fork.body}>
            <div className={fork.copy}>
              <span className={fork.chips}>
                <span className={fork.chip}>{card.chip}</span>
              </span>
              <p className={fork.title}>{card.title}</p>
              <p className={fork.description}>{card.description}</p>
            </div>
          </div>
          <div className={`${fork.media} ${styles.media}`} aria-hidden="true">
            <div className={fork.frame}>{card.screen}</div>
          </div>
          <BevelButton
            variant="primary"
            label={card.cta.label}
            badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
            className={`${fork.cta} ${styles.cta}`}
          />
        </a>
      ))}
    </div>
  );
}
