import { createPageMetadata } from "@/lib/page-metadata";
import { GATEWAY_SETUP_PROMPT } from "@/lib/setup-prompts";
import { ArrowRight, CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { AgentPicker } from "../../components/AgentPicker/AgentPicker";
import { BevelButton } from "../../components/Button/BevelButton";
import landing from "../../components/ProductLanding.module.css";
import homeStyles from "../../page.module.css";
import type { GridFeature } from "../../sections/FeatureGridSection/FeatureGridSection";
import { Footer } from "../../sections/Footer/Footer";
import { HeroSection } from "../../sections/HeroSection/HeroSection";
import { ProductLabel } from "../../sections/ProductSection/ProductSection";
import { CloudPricing, type PricingPoint } from "../CloudPricing";
import { EnterpriseSection } from "../EnterpriseSection";
import { MonitorEvents } from "../MonitorEvents";
import { findRate, formatNumber, formatRate } from "../pricing/new-pricing";
import rel from "../reliability/page.module.css";
import { SessionsView } from "../review/views";
import { DropIn } from "./DropIn";
import { FaqSection } from "./FaqSection";
import { HeroSwitch } from "./HeroSwitch";
import own from "./landing.module.css";
import page from "./metadata";
import { modelStats } from "./model-stats";
import { ModelCards } from "./ModelCards";
import gatewayStyles from "./page.module.css";
import { UsageView } from "./UsageView";

export const metadata = createPageMetadata(page);

const DEMO = "https://zcal.co/t/thesys/demo";

/* What one base URL turns on: Cloud, as one card. Its points are
   Reliability's and Review's; its shot sets the two products' screens one over the other, and a
   button opens each product's page. */
const PRODUCTS: {
  tag: string;
  /* A button per product page the card covers. */
  links: { label: string; href: string }[];
  /* The title, one entry per line. */
  title: string[];
  points: string[];
  art: ReactNode;
  /* The art draws its own windows, so the card's window is only a frame. */
  split?: true;
}[] = [
  {
    tag: "Cloud",
    links: [
      { label: "Explore Reliability", href: "/cloud/reliability" },
      { label: "Explore Review", href: "/cloud/review" },
    ],
    title: ["Fix every error,", "review every session"],
    // 99%: Autofix's repair rate on first-pass failures, from the
    // generative UI benchmark post.
    points: ["Autofix 99% of errors", "Observe sessions", "Annotate collaboratively"],
    split: true,
    art: (
      <div className={own.stackedViews}>
        <div>
          <div className={own.stackedSmall}>
            <MonitorEvents />
          </div>
        </div>
        <div>
          <div className={own.stackedWide}>
            <SessionsView />
          </div>
        </div>
      </div>
    ),
  },
];

/* What Gateway costs, from the rates /cloud/pricing shows. */
const AUTOFIX = findRate("autofix");
const EVENTS = findRate("events");
const PRICING: PricingPoint[] = [
  { product: "Gateway", price: "Free to use" },
  { product: "Model tokens", price: "Provider rates, no markup" },
  {
    product: "Autofix",
    price: `${formatNumber(AUTOFIX.free)} free fixes a month, then ${formatRate(AUTOFIX)}`,
  },
  {
    product: "Ingestion",
    price: `Free up to ${formatNumber(EVENTS.free)} events, then ${formatRate(EVENTS)}`,
  },
];

/* What an enterprise asks first: where the data goes, the paperwork, and
   where it runs. */
const ENTERPRISE: GridFeature[] = [
  {
    icon: "shield",
    title: "Zero data retention",
    description: "Chat Completions requests use zero data retention.",
  },
  {
    icon: "database",
    title: "Compliance",
    description: "GDPR, SOC 2, and ISO 27001 compliant.",
  },
  {
    icon: "devices",
    title: "Private deployment",
    description: "Run in your VPC or self-host in your environment.",
  },
];

/* Under the headline: what Gateway does with what Cloud finds, because it
   sits in the request path. */
/* The model count comes from the live list, as on the models card. */
const heroLine = (models: string | null) =>
  `Access ${models ?? "hundreds of"} models through one API. Find what breaks, and fix it as it streams.`;

/* Set up with an agent, or talk to us: the hero's pair, again at the end. */
function Actions({ className = "" }: { className?: string }) {
  return (
    <div className={`${gatewayStyles.ctaGroup} ${className}`}>
      <AgentPicker command={GATEWAY_SETUP_PROMPT} runner={false} className={rel.agentButton} />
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

/* A section of the page: its headline, its actions under it, then its
   cards. */
function Section({
  id,
  title,
  actions,
  split = false,
  children,
}: {
  id: string;
  title: ReactNode;
  actions?: ReactNode;
  split?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={own.section} aria-labelledby={id}>
      <div className={own.head} data-split={split || undefined}>
        <h2 id={id} className={own.headline}>
          {title}
        </h2>
        {actions ? <div className={own.headActions}>{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

function Checks({ points }: { points: string[] }) {
  return (
    <ul className={rel.cardPoints}>
      {points.map((point) => (
        <li key={point}>
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
          {point}
        </li>
      ))}
    </ul>
  );
}

export default async function GatewayPage() {
  const stats = await modelStats();

  return (
    <div className={`${homeStyles.page} ${landing.pageFocus} ${rel.page} ${own.page}`}>
      <div className={homeStyles.heroShell}>
        {/* The Cloud product pages' hero: the eyebrow lockup, the claim in
            ink and its reach in grey, a line on what it does, then the CTAs.
            The picture is the integration itself and how far it reaches. */}
        <HeroSection
          align="left"
          desktopFromTablet
          compact
          title={
            <>
              <span className={`${gatewayStyles.eyebrow} ${rel.heroEyebrow}`}>
                OpenUI <span className={gatewayStyles.cloudTag}>Gateway</span>
              </span>
              <span className={rel.heroAnswer}>A single integration</span>
              <span className={rel.heroAsk}>
                for all of <span className={own.nowrap}>OpenUI Cloud.</span>
              </span>
            </>
          }
          subtitle={null}
          proofSlot={<p className={rel.heroLine}>{heroLine(stats?.models ?? null)}</p>}
          commandSlot={<Actions />}
          showPlaygroundButton={false}
          showGitHubBanner={false}
          showTagline={false}
          desktopPreviewSlot={<HeroSwitch stats={stats} />}
          mobilePreviewSlot={<HeroSwitch stats={stats} />}
        />
      </div>

      <main>
        {/* 2. What it turns on: each Cloud product as a card that opens its
            page. */}
        <Section id="gateway-turns-on" title="Unlock entire Cloud with one integration.">
          <ul className={own.products}>
            {PRODUCTS.map((product) => (
              <li key={product.tag}>
                {/* Not one link: each button opens its own product page. */}
                <div className={own.product}>
                  <div className={own.productCopy}>
                    <div className={own.productTop}>
                      <ProductLabel name="OpenUI" tag={product.tag} />
                    </div>
                    <h3 className={rel.cardTitle}>
                      {product.title.map((line) => (
                        <span key={line} className={own.titleLine}>
                          {line}
                        </span>
                      ))}
                    </h3>
                    <Checks points={product.points} />
                    <div className={`${own.productCta} ${own.productCtas}`}>
                      {product.links.map((link) => (
                        <a key={link.href} href={link.href} className={own.textCta}>
                          {link.label}
                          <ArrowRight size={14} weight="bold" aria-hidden="true" />
                        </a>
                      ))}
                    </div>
                  </div>
                  <div className={own.productArt} aria-hidden="true">
                    <div
                      className={`${own.productWindow} ${product.split ? own.productWindowSplit : ""}`}
                    >
                      <div className={own.productFit}>{product.art}</div>
                    </div>
                  </div>
                </div>
              </li>
            ))}
            {/* Below Cloud: the Console's usage dashboard for Gateway's calls. */}
            <li id="gateway-usage">
              <a
                href="https://console.thesys.dev"
                className={own.product}
                target="_blank"
                rel="noreferrer"
                aria-label="OpenUI Activity: requests, tokens, and cost by model"
              >
                <div className={own.productCopy}>
                  <div className={own.productTop}>
                    <ProductLabel name="OpenUI" tag="Activity" />
                  </div>
                  <h3 className={rel.cardTitle}>
                    <span className={own.titleLine}>Requests, tokens,</span>
                    <span className={own.titleLine}>and cost by model</span>
                  </h3>
                  <Checks points={["Track usage", "Monitor spend", "View request logs"]} />
                  {/* A span: the whole card is the link. */}
                  <span className={`${own.productCta} ${own.textCta}`}>
                    Open Console
                    <ArrowUpRight size={14} strokeWidth={2.25} aria-hidden="true" />
                  </span>
                </div>
                <div className={own.productArt} aria-hidden="true">
                  <div className={own.productWindow}>
                    <div className={own.productFit}>
                      <UsageView />
                    </div>
                  </div>
                </div>
              </a>
            </li>
          </ul>
        </Section>

        {/* 3. Drop-in: your code into Gateway and out to the providers. */}
        <Section
          id="gateway-drop-in"
          title="Change one URL. Keep your stack."
          split
          actions={
            <BevelButton
              href="/docs/gateway"
              variant="secondary"
              label="View docs"
              badge={<ArrowRight size={16} weight="bold" />}
            />
          }
        >
          <DropIn />
        </Section>

        {/* 4. Models and billing, as the dashboards page's feature cards. */}
        <Section
          id="gateway-models"
          split
          title={<>{stats ? `${stats.models} models` : "Any model"}, at provider prices.</>}
          actions={
            <BevelButton
              href="/cloud/gateway/models"
              variant="secondary"
              label="Browse models"
              badge={<ArrowRight size={16} weight="bold" />}
            />
          }
        >
          <ModelCards stats={stats} />
        </Section>

        {/* 5. Enterprise. */}
        <EnterpriseSection
          titleId="gateway-enterprise"
          title="Built for enterprise requirements"
          className={own.enterprise}
          features={ENTERPRISE}
          action={
            <BevelButton
              href="https://trust.thesys.dev/?utm_source=openui&utm_medium=referral&utm_campaign=openui_to_thesys"
              variant="secondary"
              label="View trust centre"
              badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
              external
            />
          }
        />

        {/* 6. Pricing, as the other Cloud pages show it. */}
        <CloudPricing points={PRICING} />

        {/* 7. FAQ. */}
        <div className={`${landing.productFaqBand} ${rel.faqBand}`}>
          <FaqSection />
        </div>

        {/* 8. The close. */}
        <div className={`${landing.statementBand} ${landing.closingBand}`}>
          <h2 className={`${landing.statement} ${landing.statementLarge}`}>
            Every model, every fix, one endpoint.
          </h2>
          <Actions className={landing.statementActions} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
