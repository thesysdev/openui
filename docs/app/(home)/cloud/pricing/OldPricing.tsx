import {
  FeatureGridSection,
  type GridFeature,
} from "../../sections/FeatureGridSection/FeatureGridSection";
import { ProductLabel } from "../../sections/ProductSection/ProductSection";
import { GatewayPlans } from "../gateway/GatewayPlans";
import layout from "../gateway/sections.module.css";
import styles from "./OldPricing.module.css";

const BILLING_DETAILS: GridFeature[] = [
  {
    icon: "chart",
    title: "Pay only provider rates",
    description:
      "Keep model spend predictable with zero token markup, or bring your existing provider keys.",
  },
  {
    icon: "shield",
    title: "Never pay extra for repair",
    description: "Every validation and correction call is already included in your Gateway plan.",
  },
  {
    icon: "database",
    title: "Keep requests private",
    description: "Chat Completions requests use zero data retention by default.",
  },
];

// Pricing in effect until January 5, 2027. Delete this file when the new pricing launches.
export function OldPricing() {
  return (
    <>
      <section
        className={`${layout.section} ${styles.productSection}`}
        aria-labelledby="gateway-plans"
      >
        <div className={layout.sectionLockup}>
          <div className={styles.productLead}>
            <ProductLabel name="OpenUI" tag="Gateway" />
            <h2 id="gateway-plans" className={`${layout.heading} ${styles.gatewayTitle}`}>
              Reliability for production
              <br />
              Generative UI.
            </h2>
          </div>
          <div className={styles.supporting}>
            <p className={layout.lead}>
              Ship Generative UI your users can trust. Gateway repairs invalid output, keeps
              requests moving through provider outages, and shows where usage and spend go.
            </p>
            <p className={styles.priceNote}>From $0 per month</p>
          </div>
        </div>

        <div className={layout.diagram}>
          <GatewayPlans detailed />
        </div>
        {/* Restore the shared <LogoStrip variant="cloud" /> here after Rabi confirms
              which Gateway customer logos are approved for public use. */}
        <div className={styles.billingDetails}>
          <FeatureGridSection
            features={BILLING_DETAILS}
            showHeader={false}
            showCompat={false}
            showBottomSeparator={false}
            flushOuterCards
            flushSectionPadding
            mobileAccordion={false}
          />
        </div>
        <p className={styles.freeModelNote}>
          API calls are included in each plan. LLM tokens are billed separately at provider rates.
          Annual billing saves up to 20%. Free models have zero LLM cost.
        </p>
      </section>
    </>
  );
}
