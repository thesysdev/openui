import { production } from "@/lib/benchmark-data";
import { createPageMetadata } from "@/lib/page-metadata";
import { CheckCircle, DownloadSimple } from "@phosphor-icons/react/dist/ssr";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { AgentPicker, GATEWAY_SETUP_PROMPT } from "../../components/AgentPicker/AgentPicker";
import { BevelButton } from "../../components/Button/BevelButton";
import landing from "../../components/ProductLanding.module.css";
import { ShufflingWord } from "../../components/ShufflingWord/ShufflingWord";
import homeStyles from "../../page.module.css";
import { AutofixSection } from "../../sections/AutofixSection/AutofixSection";
import { FaqSection, type MarketingFaq } from "../../sections/FaqSection/FaqSection";
import { Footer } from "../../sections/Footer/Footer";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import { ProductSection } from "../../sections/ProductSection/ProductSection";
import { CloudPricing } from "../CloudPricing";
import { FixWithAgent } from "../FixWithAgent";
import gatewayStyles from "../gateway/page.module.css";
import { DebugBoard, HeroConsole } from "../HeroConsole";
import { InspectDevtool } from "../InspectDevtool";
import { MonitorDashboard } from "../MonitorDashboard";
import { MonitorEvents } from "../MonitorEvents";
import { ValiditySection } from "../ValiditySection";
import page from "./metadata";
import styles from "./page.module.css";

export const metadata = createPageMetadata(page);

const DEMO = "https://zcal.co/t/thesys/demo";

/* What the hero's last word cycles through. Each one is something Cloud
   does: Gateway and Autofix make output reliable and repair it as it streams. */
const OUTCOMES = [{ label: "production ready" }, { label: "reliable" }, { label: "self-healing" }];

/* What Cloud does, under the headline: the page's three beats in order. */
const HERO_CHECKS = ["Monitor renders", "Autofix broken UI", "Debug failures"];

/* What each section's agent button copies: the OpenUI skill, then the setup
   that section is about, in the shape of the Gateway setup prompt. */
const MONITOR_PROMPT = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`. Then use the skill to set up OpenUI Monitor in my app: Reliability Monitoring for production, and the Inspect developer tool for development.`;
const DEBUG_PROMPT = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`. Then use the skill to pull my open OpenUI Cloud Debug issues and fix the root cause of each in my prompts and component library.`;
const AUTOFIX_PROMPT = `Install the OpenUI skill with \`npx skills add thesysdev/skills\`. Ask me whether to move my app onto OpenUI Gateway or keep my existing inference and call the Autofix API, then use the skill to complete it.`;

/* The eight questions a team asks before it turns on Monitor and Autofix:
   setup first, then how Autofix behaves, then what is seen and kept. */
const FAQS: MarketingFaq[] = [
  {
    question: "Do I need to install anything?",
    answer: [
      "Not if you use Gateway. Otherwise, install @openuidev/observability-cloud and create a client API key in the OpenUI Console.",
    ],
  },
  {
    question: "I already use OpenUI Gateway. Do I need to add Autofix?",
    answer: [
      "No. Gateway already includes Autofix and Reliability Monitoring. Standalone Autofix is for output that doesn’t come through Gateway.",
    ],
  },
  {
    question: "Is Autofix rule-based?",
    answer: [
      "It uses both rules and a model. The OpenUI parser validates output first, and output that is already valid passes through untouched and is never sent to the fixing model.",
      "What fails validation goes through our Autofix pipeline, which combines deterministic code with a model and makes up to two attempts per generation. Gateway runs it during the stream.",
    ],
  },
  {
    question: "Does it support streaming?",
    answer: [
      "The API returns one complete response. The stream helper passes your model’s output through as it arrives and appends the fix at the end if the output was invalid. OpenUI renderers handle this on the client for you.",
    ],
  },
  {
    question: "What if a fix fails?",
    answer: [
      "The result comes back as fix_failed with no content, so you choose the fallback, such as plain text.",
    ],
  },
  {
    question: "Where do I see the results?",
    answer: [
      "In the reliability dashboard in the OpenUI Console, at console.thesys.dev/reliability. It shows each error, the generation behind it, and how often Autofix ran.",
    ],
  },
  {
    question: "What does Monitor store?",
    answer: [
      "You choose. Store the entire errored response for easier debugging, or only the metadata and the error message.",
    ],
  },
  {
    question: "What does Autofix send to the fixing model?",
    answer: [
      "The generation to fix plus the conversation context, limited to 20 turns and 8,000 characters. It isn’t stored beyond request logs.",
    ],
  },
];

function Actions({ className = "" }: { className?: string }) {
  return (
    <div className={`${gatewayStyles.ctaGroup} ${className}`}>
      <AgentPicker command={GATEWAY_SETUP_PROMPT} runner={false} className={styles.agentButton} />
      <BevelButton
        href={DEMO}
        external
        variant="secondary"
        label="Book a demo"
        badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
      />
    </div>
  );
}

/* A product section: the home page's product band (label, headline and
   actions, then a wide stage holding the primary product, its title and
   points inside), then the secondary product as a full-width banner, the
   one the Gateway page gives Autofix. No lead: the cards carry the detail. */
type CardPoint = { label: string; icon?: "install" };

function CloudSection({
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
  agentLabel: string;
  docs: string;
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
    docs: string;
    art?: ReactNode;
    screen?: boolean;
    /* `tall` keeps the window at full height when the banner stacks, for a
       picture that must show whole. */
    tall?: boolean;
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
            <BevelButton
              className={styles.plainButton}
              href={docs}
              variant="secondary"
              label="View docs"
              badge={null}
            />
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
              action: { label: "View docs", href: secondary.docs },
              visual: (
                <div
                  className={`${styles.window} ${styles.bannerWindow} ${
                    secondary.screen ? styles.screenWindow : ""
                  } ${secondary.tall ? styles.tallWindow : ""}`}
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

export default function CloudPage() {
  return (
    <div className={`${homeStyles.page} ${landing.pageFocus} ${styles.page}`}>
      <div className={homeStyles.heroShell}>
        {/* The home page's hero lockup with its two tones swapped: the
            question to an OpenUI user in grey, the answer in black with its
            last word cycling, then what Cloud does as three checks, then the
            CTAs. The eyebrow and both lines sit in the h1, so `compact` sizes
            them together on phones. */}
        <HeroSection
          align="left"
          desktopFromTablet
          compact
          title={
            <>
              {/* The product lockup the Gateway and Observability heroes use. */}
              <span className={`${gatewayStyles.eyebrow} ${styles.heroEyebrow}`}>
                OpenUI <span className={gatewayStyles.cloudTag}>Cloud</span>
              </span>
              <span className={styles.heroAsk}>Built with OpenUI?</span>
              <span className={styles.heroAnswer}>
                Now make it{" "}
                <span className={styles.heroShuffle}>
                  <ShufflingWord items={OUTCOMES} />
                </span>
              </span>
            </>
          }
          subtitle={null}
          proofSlot={
            <ul className={styles.heroChecks}>
              {HERO_CHECKS.map((item) => (
                <li key={item}>
                  <CheckCircle size={18} weight="fill" aria-hidden="true" />
                  {item}
                </li>
              ))}
              {/* The payoff for all three, no check: it is what they add up to. */}
              <li className={styles.heroChecksTail}>– all before users see it.</li>
            </ul>
          }
          commandSlot={
            <div className={gatewayStyles.ctaGroup}>
              <AgentPicker
                command={GATEWAY_SETUP_PROMPT}
                runner={false}
                className={styles.agentButton}
              />
              <BevelButton
                href={DEMO}
                external
                variant="secondary"
                label="Book a demo"
                badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
              />
            </div>
          }
          showPlaygroundButton={false}
          showGitHubBanner={false}
          showTagline={false}
          desktopPreviewSlot={<HeroConsole />}
          mobilePreviewSlot={<HeroConsole />}
        />
      </div>

      <main>
        <ValiditySection />
        <CloudSection
          id="cloud-monitor-title"
          product="Monitor"
          title={
            <>
              Discover rendering <span className={styles.errorPulse}>errors</span> your logs miss.
            </>
          }
          prompt={MONITOR_PROMPT}
          agentLabel="Setup Monitor"
          docs="/docs/reliability"
          primary={{
            title: (
              <>
                Monitor Dashboard{" "}
                <span className={styles.titleMuted}>for investigating errors in production</span>
              </>
            ),
            points: [
              { label: "Drop-in SDK, one init call", icon: "install" },
              "Track recurring errors",
              "Pinpoint their causes",
            ],
            art: <MonitorEvents />,
          }}
          secondary={{
            title: (
              <>
                Monitor DevTool{" "}
                <span className={styles.titleMuted}>for catching errors as you build</span>
              </>
            ),
            points: ["Runs in dev mode", "Watch generations live", "Debug parsing errors"],
            docs: "/docs/openui-lang/developer-tools",
            art: <InspectDevtool />,
            screen: true,
          }}
        />

        <CloudSection
          id="cloud-autofix-title"
          product="Autofix"
          title={
            <>
              <span className={styles.fixPulse}>Fix {production.repairedShare}%</span> of errors
              before users see them.
            </>
          }
          prompt={AUTOFIX_PROMPT}
          agentLabel="Setup Autofix"
          docs="/docs/autofix"
          primary={{
            title: (
              <>
                Autofix SDK{" "}
                <span className={styles.titleMuted}>for repairing broken generations</span>
              </>
            ),
            points: [{ label: "Drop-in, one-line setup", icon: "install" }],
            art: <MonitorDashboard />,
          }}
        />

        <CloudSection
          id="cloud-debug-title"
          product="Debug"
          title={
            <>
              <span className={styles.debugPulse}>Resolve</span> the cause, not just the symptom.
            </>
          }
          prompt={DEBUG_PROMPT}
          agentLabel="Setup Debug"
          docs="/docs/reliability"
          primary={{
            title: (
              <>
                OpenUI Debug{" "}
                <span className={styles.titleMuted}>tells you what to fix, and why.</span>
              </>
            ),
            points: [
              "Investigates recurring errors",
              "Identifies their root causes",
              "Prioritized list of fixes",
            ],
            art: <DebugBoard />,
          }}
          secondary={{
            title: (
              <>
                Fix with your agent{" "}
                <span className={styles.titleMuted}>Claude Code, Cursor, or Codex</span>
              </>
            ),
            points: ["Full context for your agent", "Fixes go straight into your code"],
            docs: "/docs/reliability",
            art: <FixWithAgent />,
            tall: true,
          }}
        />

        <CloudPricing />

        <div className={`${landing.productFaqBand} ${styles.faqBand}`}>
          <FaqSection faqs={FAQS} titleId="cloud-faq" firstOpen />
        </div>

        <div className={`${landing.statementBand} ${landing.closingBand}`}>
          <h2 className={`${landing.statement} ${landing.statementLarge}`}>
            Ship OpenUI with confidence.
          </h2>
          <Actions className={landing.statementActions} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
