import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import gatewayStyles from "../../cloud/gateway/page.module.css";
import { BevelButton } from "../../components/Button/BevelButton";
import { FadedDither } from "../../components/FadedDither/FadedDither";
import { IllustratedFeatures } from "../../components/IllustratedFeatures/IllustratedFeatures";
import featureStyles from "../../components/IllustratedFeatures/IllustratedFeatures.module.css";
import styles from "../../components/ProductLanding.module.css";
import deviceStyles from "../../dashboards/DashboardHero.module.css";
import homeStyles from "../../page.module.css";
import { Footer } from "../../sections/Footer/Footer";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import { BuiltWith } from "./BuiltWith";
import page from "./page.module.css";
import { ProblemPair } from "./ProblemPair";
import { RotatingWord } from "./RotatingWord";
import { SurfaceStage } from "./SurfaceStage";
import { UseCaseStage } from "./UseCaseStage";

export const metadata: Metadata = {
  title: "One-shot assistants | Assistants that respond as you type",
  description:
    "Intent-1 and OpenUI let people book, order and buy in one go. The interface builds itself as they type.",
  alternates: { canonical: "/labs/one-shot-assistants" },
  openGraph: {
    title: "One-shot assistants | Assistants that respond as you type",
    description: "Intent-1 understands what people want as they type. OpenUI shows it as live UI.",
    url: "/labs/one-shot-assistants",
    type: "website",
  },
};

/* The words that take turns at the end of the hero title. */
const TITLE_WORDS = ["travel", "shopping", "research"] as const;

/* The two full-width feature stages under the problem cards. */
const FEATURES = [
  {
    id: "use-case",
    title: "Works across any use case",
    lead: "Build one-shot assistants for shopping, food, rides, travel and tickets.",
    stage: <UseCaseStage />,
  },
  {
    id: "surface",
    title: "Works across any surface",
    lead: "Run one-shot assistants on laptops, phones, watches and more.",
    stage: <SurfaceStage />,
  },
];

/* The live one-shot assistant demo. */
const DEMO = "https://ai-autocomplete.com/demo/openui?demoId=27ab72f5-3bcd-4969-a689-489c716c6ac8";

/* The Intent-1 + OpenUI starter app. */
const STARTER = "https://github.com/magicx-ai/intent-1-openui-starter";

export default function OneShotAssistantsPage() {
  const artwork = (
    <div className={`${gatewayStyles.heroArtSpace} ${deviceStyles.stage} ${page.heroStage}`}>
      <FadedDither band="light" className={gatewayStyles.heroShader} />
      <div className={gatewayStyles.heroArtwork}>
        {/* The Dashboards hero's device, with the Yosemite stay reel on its screen. */}
        <div className={`${deviceStyles.scene} ${page.heroScene}`}>
          <div className={deviceStyles.device}>
            <div className={deviceStyles.screen}>
              <iframe
                src="/one-shot-assistants/hero.html"
                title="A sentence is typed, each phrase opens a picker, and a Yosemite weekend stay gets booked"
                className={page.reel}
                scrolling="no"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`${homeStyles.page} ${styles.pageFocus} ${page.page}`}>
      <div className={homeStyles.heroShell}>
        <HeroSection
          align="left"
          desktopFromTablet
          smallSubtitle
          tightDesktopSpacing={false}
          splitLockup
          flushInnerInlinePadding
          title={
            <span className={gatewayStyles.titleBlock}>
              <span className={gatewayStyles.eyebrow}>
                {/* One flex item, so the eyebrow's gap doesn't widen the spaces. */}
                <span>
                  Powered by <span className={page.fade}>OpenUI</span> and{" "}
                  <span className={page.fade}>Intent-1</span>
                </span>
              </span>
              <span className={gatewayStyles.title}>
                Build one-shot
                <br />
                assistants for <RotatingWord words={TITLE_WORDS} />
              </span>
            </span>
          }
          subtitle={
            <span className={`${gatewayStyles.subtitle} ${styles.heroSubtitle}`}>
              Skip the back-and-forth with your assistant.{" "}
              <span className={page.nowrap}>One-shot</span> assistants get the whole task done in
              one turn.
            </span>
          }
          commandSlot={
            <div className={gatewayStyles.ctaGroup}>
              <BevelButton
                href={DEMO}
                external
                variant="primary"
                label="Live Demo"
                badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
              />
              <BevelButton
                href={STARTER}
                external
                variant="secondary"
                label="Explore GitHub"
                badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
              />
            </div>
          }
          showPlaygroundButton={false}
          showGitHubBanner={false}
          showTagline={false}
          desktopPreviewSlot={artwork}
          mobilePreviewSlot={artwork}
        />
      </div>
      <main>
        <section
          className={`${styles.statementBand} ${page.problemBand}`}
          aria-label="The problem with today’s assistants"
        >
          <ProblemPair />
        </section>
        <div className={`${styles.featuresBand} ${page.featuresBand}`}>
          <div className={`${styles.featuresInner} ${page.featureList}`}>
            <IllustratedFeatures>
              {FEATURES.map((feature) => (
                <article
                  key={feature.id}
                  className={featureStyles.feature}
                  data-span="full"
                  aria-labelledby={`one-shot-${feature.id}-title`}
                >
                  {/* Title and lead above the stage, at the section-head sizes
                      the Dashboards page uses, not the card's small caption. */}
                  <div className={page.featureHead}>
                    <h2 id={`one-shot-${feature.id}-title`} className={page.featureTitle}>
                      {feature.title}
                    </h2>
                    <p className={page.featureLead}>{feature.lead}</p>
                  </div>
                  {/* A flat fill, no shader behind the artwork. */}
                  <div className={`${featureStyles.stage} ${page.featureStage}`} data-flat>
                    <div className={featureStyles.stageArt}>{feature.stage}</div>
                  </div>
                </article>
              ))}
            </IllustratedFeatures>
          </div>
        </div>
        <section
          className={`${styles.howBand} ${page.builtBand}`}
          aria-labelledby="one-shot-built-title"
        >
          <div className={styles.howInner}>
            <h2 id="one-shot-built-title" className={`${styles.howTitle} ${page.center}`}>
              Built with OpenUI and Intent-1.
            </h2>
            <BuiltWith />
          </div>
        </section>

        {/* The closing line and the hero's two actions, as the Cloud pages close. */}
        <div className={`${styles.statementBand} ${styles.closingBand} ${page.closing}`}>
          <h2 className={`${styles.statement} ${styles.statementLarge}`}>
            Build your first <span className={page.nowrap}>one-shot</span> assistant.
          </h2>
          <div className={`${gatewayStyles.ctaGroup} ${styles.statementActions}`}>
            <BevelButton
              href={DEMO}
              external
              variant="primary"
              label="Live Demo"
              badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
            />
            <BevelButton
              href={STARTER}
              external
              variant="secondary"
              label="Explore GitHub"
              badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
            />
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
