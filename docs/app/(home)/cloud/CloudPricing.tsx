import { CheckCircle } from "@phosphor-icons/react/dist/ssr";
import { ArrowUpRight } from "lucide-react";
import { BevelButton } from "../components/Button/BevelButton";
import styles from "./CloudPricing.module.css";

/* What each product costs, as the page's checks: the product in ink, its
   price after it. Ingestion is free up to 10K events and then priced per
   100,000, the Monitor dashboard adds nothing on top, Autofix charges only
   for responses it fixes, after 100 free a month, and Debug is an open-source DevTool, always free.
   The full plans live on /cloud/pricing. */
export type PricingPoint = { product: string; price: string };

const POINTS: PricingPoint[] = [
  { product: "Debug", price: "Always free and open source" },
  { product: "Ingestion", price: "Free up to 10K events, then $10 per 100,000 events" },
  { product: "Monitor dashboard", price: "No additional cost" },
  {
    product: "Autofix",
    price: "100 free fixes a month, then $0.005 per fix, only for responses that are fixed",
  },
];

/* One banner in the product cards' grey: the title with the prices as
   points under it, and the way to the full plans on the right. A page
   passes its own points; the default is Reliability's. */
export function CloudPricing({ points = POINTS }: { points?: PricingPoint[] } = {}) {
  return (
    <section className={styles.section} aria-labelledby="cloud-pricing-title">
      <div className={styles.banner}>
        <div className={styles.copy}>
          <h2 id="cloud-pricing-title" className={styles.title}>
            Pricing
          </h2>
          <ul className={styles.points}>
            {points.map((point) => (
              <li key={point.product}>
                <CheckCircle size={18} weight="fill" aria-hidden="true" />
                <span>
                  <b>{point.product}</b> {point.price}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <BevelButton
          href="/cloud/pricing"
          variant="secondary"
          label="View pricing"
          badge={<ArrowUpRight size={16} strokeWidth={2.25} />}
        />
      </div>
    </section>
  );
}
