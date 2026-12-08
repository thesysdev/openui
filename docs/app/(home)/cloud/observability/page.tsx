import { createPageMetadata } from "@/lib/page-metadata";
import { OBSERVABILITY_SETUP_PROMPT } from "@/lib/setup-prompts";
import { ArrowUpRight } from "lucide-react";
import { AgentPicker } from "../../components/AgentPicker/AgentPicker";
import { BevelButton } from "../../components/Button/BevelButton";
import { ExternalTextLink } from "../../components/ExternalTextLink/ExternalTextLink";
import landing from "../../components/ProductLanding.module.css";
import { ShufflingWord } from "../../components/ShufflingWord/ShufflingWord";
import homeStyles from "../../page.module.css";
import type { GridFeature } from "../../sections/FeatureGridSection/FeatureGridSection";
import { Footer } from "../../sections/Footer/Footer";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import { CloudProductSection } from "../CloudProductSection";
import { EnterpriseSection } from "../EnterpriseSection";
import gatewayStyles from "../gateway/page.module.css";
import styles from "../reliability/page.module.css";
import { FaqSection } from "./FaqSection";
import page from "./metadata";
import { ObservabilityConsole } from "./ObservabilityConsole";
import own from "./page.module.css";
import {
  AnnotateView,
  AnnotationsView,
  SessionDetailsView,
  SessionsView,
  TraceView,
} from "./views";

export const metadata = createPageMetadata(page);

const DEMO = "https://zcal.co/t/thesys/demo";

/* What the hero's last word cycles through: what the page is for, from the
   user's side. */
const OBSESSIONS = [{ label: "satisfaction" }, { label: "delight" }, { label: "experience" }];

/* The page's four sections, in order, under the headline, in one plain
   sentence. */
const HERO_LINE =
  "Observe sessions, annotate collaboratively, investigate traces, and fix with your agent.";

/* What a reader needs before sending user data: that it is secure,
   compliant, and theirs to control. The API behind the third belongs in
   the SDK reference. */
const TRUST_ITEMS: GridFeature[] = [
  {
    icon: "key",
    title: "Data controls",
    description: "Keep responses in the browser and capture only the metadata you need.",
  },
  {
    icon: "shield",
    title: "Your data stays yours",
    description:
      "Your data stays private and is never used to train models. Deploy in your VPC or self-host.",
  },
  {
    icon: "database",
    title: "Compliance",
    description: (
      <>
        Find GDPR, SOC 2, and ISO 27001 evidence in the{" "}
        <ExternalTextLink href="https://trust.thesys.dev">Trust centre</ExternalTextLink>.
      </>
    ),
  },
];

/* Set up with an agent, or talk to us: the hero's pair, again at the end. */
function Actions({ className = "" }: { className?: string }) {
  return (
    <div className={`${gatewayStyles.ctaGroup} ${className}`}>
      <AgentPicker
        command={OBSERVABILITY_SETUP_PROMPT}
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

/* The reliability page's structure for the other Cloud product: the hero
   and its console, then a section for each thing it does (sessions,
   annotations, traces, fixing with an agent), then trust, the FAQ and the
   close. */
export default function ObservabilityPage() {
  return (
    <div className={`${homeStyles.page} ${landing.pageFocus} ${styles.page} ${own.page}`}>
      <div className={homeStyles.heroShell}>
        {/* The reliability hero's lockup: the question to an OpenUI user in
            grey, the answer in black with its last word cycling, then a
            sentence on what it does, then the CTAs. */}
        <HeroSection
          align="left"
          desktopFromTablet
          compact
          title={
            <>
              <span className={`${gatewayStyles.eyebrow} ${styles.heroEyebrow}`}>
                OpenUI <span className={gatewayStyles.cloudTag}>Observability</span>
              </span>
              <span className={styles.heroAsk}>Shipped with OpenUI?</span>
              <span className={styles.heroAnswer}>
                Now obsess over user{" "}
                <span className={styles.heroShuffle}>
                  <ShufflingWord items={OBSESSIONS} />
                </span>
              </span>
            </>
          }
          subtitle={null}
          proofSlot={<p className={styles.heroLine}>{HERO_LINE}</p>}
          commandSlot={<Actions />}
          showPlaygroundButton={false}
          showGitHubBanner={false}
          showTagline={false}
          desktopPreviewSlot={<ObservabilityConsole />}
          mobilePreviewSlot={<ObservabilityConsole />}
        />
      </div>

      <main>
        <CloudProductSection
          id="observability-sessions-title"
          product="Sessions"
          title={
            <>
              See how your users <span className={styles.debugPulse}>interact</span> with your
              agent.
            </>
          }
          prompt={OBSERVABILITY_SETUP_PROMPT}
          primary={{
            title: (
              <>
                Sessions{" "}
                <span className={styles.titleMuted}>for every conversation in production</span>
              </>
            ),
            points: [
              { label: "Drop-in SDK, one init call", icon: "install" },
              "All your sessions in one place",
              "Sort and filter to the interesting ones",
            ],
            art: <SessionsView />,
          }}
          secondary={{
            title: (
              <>
                Session details{" "}
                <span className={styles.titleMuted}>for everything behind a conversation</span>
              </>
            ),
            points: ["Get a quick overview of any session", "Understand cost and latency"],
            art: <SessionDetailsView />,
            fade: true,
          }}
        />

        <CloudProductSection
          id="observability-annotations-title"
          product="Annotations"
          title={
            <>
              Add <span className={styles.fixPulse}>feedback</span> in context, on any session.
            </>
          }
          prompt={OBSERVABILITY_SETUP_PROMPT}
          primary={{
            title: (
              <>
                Annotations <span className={styles.titleMuted}>for feedback in context</span>
              </>
            ),
            points: ["Annotate right on the response", "All feedback organized by session"],
            art: <AnnotateView />,
          }}
          secondary={{
            title: (
              <>
                Share insights{" "}
                <span className={styles.titleMuted}>and improve your agent collaboratively</span>
              </>
            ),
            points: ["@mention any team member", "Jump straight to the annotated context"],
            art: <AnnotationsView />,
          }}
        />

        <CloudProductSection
          id="observability-traces-title"
          product="Traces"
          title={
            <>
              Deep dive with <span className={own.tracePulse}>traces</span>.
            </>
          }
          prompt={OBSERVABILITY_SETUP_PROMPT}
          primary={{
            title: (
              <>
                Traces{" "}
                <span className={styles.titleMuted}>
                  for investigating the steps in the background
                </span>
              </>
            ),
            points: [
              "Track latency per step",
              "Count tokens in and out",
              "Inspect every tool call",
            ],
            art: <TraceView />,
          }}
        />

        {/* The close of the loop: the notes the team left, handed to a
            coding agent from the Annotations page, the popover open on the
            prompt it copies. */}
        <CloudProductSection
          id="observability-fix-title"
          product="Fixes"
          title={
            <>
              Turn findings into <span className={own.agentPulse}>fixes</span>.
            </>
          }
          prompt={OBSERVABILITY_SETUP_PROMPT}
          primary={{
            title: (
              <>
                Fix issues <span className={styles.titleMuted}>with your agent</span>
              </>
            ),
            points: ["Works with any agent", "Suggestions equipped with complete context"],
            art: <AnnotationsView fix="open" />,
          }}
        />

        <EnterpriseSection
          titleId="observability-trust"
          title="Secure, compliant, and under your control"
          className={own.trustSection}
          features={TRUST_ITEMS}
        />

        <div className={`${landing.productFaqBand} ${styles.faqBand}`}>
          <FaqSection />
        </div>

        <div className={`${landing.statementBand} ${landing.closingBand}`}>
          <h2 className={`${landing.statement} ${landing.statementLarge}`}>
            See what your users see.
          </h2>
          <Actions className={landing.statementActions} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
