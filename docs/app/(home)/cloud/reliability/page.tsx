import { production } from "@/lib/benchmark-data";
import { createPageMetadata } from "@/lib/page-metadata";
import { RELIABILITY_SETUP_PROMPT } from "@/lib/setup-prompts";
import { ArrowUpRight } from "lucide-react";
import { AgentPicker } from "../../components/AgentPicker/AgentPicker";
import { BevelButton } from "../../components/Button/BevelButton";
import landing from "../../components/ProductLanding.module.css";
import { ShufflingWord } from "../../components/ShufflingWord/ShufflingWord";
import homeStyles from "../../page.module.css";
import { FaqSection, type MarketingFaq } from "../../sections/FaqSection/FaqSection";
import { Footer } from "../../sections/Footer/Footer";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import { CloudPricing } from "../CloudPricing";
import { CloudProductSection } from "../CloudProductSection";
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

/* What Cloud does, under the headline, in one plain sentence: the page's
   three beats in order. */
const HERO_LINE =
  "Monitor every render, autofix broken UI, and debug failures before users see them.";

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
    question: "How does Autofix work?",
    answer: [
      "It's rule-based plus an LLM. The OpenUI parser validates output first, and output that is already valid passes through untouched and is never sent to the fixing model.",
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
    question: "How can I use Monitor without sharing my data?",
    answer: [
      "Set Monitor to store only the metadata and the error message, so your generated responses are never kept. If you want easier debugging, you can choose to store the entire errored response instead.",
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
      <AgentPicker
        command={RELIABILITY_SETUP_PROMPT}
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
  );
}

export default function CloudPage() {
  return (
    <div className={`${homeStyles.page} ${landing.pageFocus} ${styles.page}`}>
      <div className={homeStyles.heroShell}>
        {/* The home page's hero lockup with its two tones swapped: the
            question to an OpenUI user in grey, the answer in black with its
            last word cycling, then what Cloud does in a sentence, then the
            CTAs. The eyebrow and both lines sit in the h1, so `compact` sizes
            them together on phones. */}
        <HeroSection
          align="left"
          desktopFromTablet
          compact
          title={
            <>
              {/* The product lockup the Observability hero uses too. */}
              <span className={`${gatewayStyles.eyebrow} ${styles.heroEyebrow}`}>
                OpenUI <span className={gatewayStyles.cloudTag}>Reliability</span>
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
          proofSlot={<p className={styles.heroLine}>{HERO_LINE}</p>}
          commandSlot={
            <div className={gatewayStyles.ctaGroup}>
              <AgentPicker
                command={RELIABILITY_SETUP_PROMPT}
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
        <CloudProductSection
          id="cloud-monitor-title"
          product="Monitor"
          title={
            <>
              Discover rendering <span className={styles.errorPulse}>errors</span> your logs miss.
            </>
          }
          prompt={RELIABILITY_SETUP_PROMPT}
          agentLabel="Setup Monitor"
          docs="/docs/reliability/dashboard"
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

        <CloudProductSection
          id="cloud-autofix-title"
          product="Autofix"
          title={
            <>
              <span className={styles.fixPulse}>Fix {production.repairedShare}%</span> of errors
              before users see them.
            </>
          }
          prompt={RELIABILITY_SETUP_PROMPT}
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

        <CloudProductSection
          id="cloud-debug-title"
          product="Debug"
          title={
            <>
              <span className={styles.debugPulse}>Resolve</span> the cause, not just the symptom.
            </>
          }
          prompt={RELIABILITY_SETUP_PROMPT}
          agentLabel="Setup Debug"
          docs="/docs/reliability/optimizing"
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
