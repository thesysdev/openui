import { ArrowRight, CheckCircle, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import type { ReactNode } from "react";
import { AgentPicker } from "../components/AgentPicker/AgentPicker";
import { BevelButton } from "../components/Button/BevelButton";
import { AutofixSection } from "../sections/AutofixSection/AutofixSection";
import { ProductSection } from "../sections/ProductSection/ProductSection";
/* The Cloud product pages share the reliability page's section styles. */
import styles from "./reliability/page.module.css";

/* A Cloud product section: the home page's product band (label, headline
   and actions, then a wide stage holding the primary product, its title
   and points inside), then the secondary product as a full-width banner,
   the one the Gateway page gives Autofix. No lead: the cards carry the
   detail. Reliability and Observability both build their pages from it. */
type CardPoint = { label: string; icon?: "install" };

export function CloudProductSection({
  id,
  product,
  title,
  prompt,
  agentLabel,
  docs,
  primary,
  secondary,
}: {
  id: string;
  product: string;
  title: ReactNode;
  prompt: string;
  agentLabel?: string;
  /* Leave it out and the section's only action is the agent setup. */
  docs?: string;
  /* Each product's `art` is its picture; until it is drawn, a placeholder
     window holds its place. */
  /* A point is its text, or its text with an icon in place of the check:
     "install" for a setup point. */
  primary: { title: ReactNode; points: (string | CardPoint)[]; art?: ReactNode };
  /* `screen` hangs the banner's window from the card's top edge instead, so
     a whole screen shows with its foot, clipped from above.
     Leave it out and the section is the primary card alone. */
  secondary?: {
    title: ReactNode;
    points: string[];
    /* The banner's button to its docs; leave it out for none. */
    docs?: string;
    art?: ReactNode;
    screen?: boolean;
    /* `tall` keeps the window at full height when the banner stacks, for a
       picture that must show whole. */
    tall?: boolean;
    /* `fade` fades the picture out towards the copy on its left. */
    fade?: boolean;
  };
}) {
  return (
    <div className={styles.cloudSection}>
      <ProductSection
        name="OpenUI"
        tag={product}
        headline={title}
        headingLevel="h2"
        headingId={id}
        actions={
          <>
            <AgentPicker
              command={prompt}
              runner={false}
              label={agentLabel}
              className={styles.agentButton}
            />
            {docs ? (
              <BevelButton
                href={docs}
                variant="secondary"
                label="View docs"
                badge={<ArrowRight size={16} weight="bold" />}
              />
            ) : null}
          </>
        }
        art={
          /* The primary's card: its title and line inside, top left, and
             its picture under them, running off the card's bottom edge. */
          <div className={styles.card}>
            <div className={styles.cardCopy}>
              <h3 className={styles.cardTitle}>{primary.title}</h3>
              {/* What it gives you, as the hero's checks: one row, wrapping. */}
              <ul className={styles.cardPoints}>
                {primary.points.map((entry) => {
                  const point = typeof entry === "string" ? { label: entry } : entry;
                  return (
                    <li key={point.label}>
                      {point.icon === "install" ? (
                        <span className={styles.pointIcon} aria-hidden="true">
                          <DownloadSimple size={12} weight="bold" />
                        </span>
                      ) : (
                        <CheckCircle size={18} weight="fill" aria-hidden="true" />
                      )}
                      {point.label}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className={styles.cardArt}>
              <div className={styles.window} aria-hidden="true">
                {/* On phones the picture keeps its desktop layout and is
                    scaled down to the window, rather than reflowing. */}
                <div className={styles.fit}>{primary.art}</div>
              </div>
            </div>
          </div>
        }
        fullBleedArt
        shader={false}
        stageAspectRatio="1200 / 560"
        stageMobileAspectRatio="auto"
        cards={[]}
      />
      {/* The secondary: the Gateway page's Autofix banner, in the primary
          card's material, close under it so the two read as a pair. */}
      {secondary ? (
        <div className={styles.bannerSlot}>
          <AutofixSection
            headingLevel="h3"
            content={{
              title: secondary.title,
              /* The banner sets this inside a paragraph, which cannot hold a
               list, so the points are spans with list roles. */
              description: (
                <span className={styles.bannerPoints} role="list">
                  {secondary.points.map((point) => (
                    <span key={point} role="listitem">
                      <CheckCircle size={18} weight="fill" aria-hidden="true" />
                      {point}
                    </span>
                  ))}
                </span>
              ),
              action: secondary.docs ? { label: "View docs", href: secondary.docs } : undefined,
              visual: (
                <div
                  className={`${styles.window} ${styles.bannerWindow} ${
                    secondary.screen ? styles.screenWindow : ""
                  } ${secondary.tall ? styles.tallWindow : ""} ${
                    secondary.fade ? styles.fadeLeft : ""
                  }`}
                  aria-hidden="true"
                >
                  <div className={`${styles.fit} ${styles.fitBanner}`}>{secondary.art}</div>
                </div>
              ),
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
