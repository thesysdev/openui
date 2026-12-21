import { createPageMetadata } from "@/lib/page-metadata";
import pageStyles from "../../page.module.css";
import { Footer } from "../../sections/Footer/Footer";
import page from "./metadata";
import { NewPricing } from "./NewPricing";
import { OldPricing } from "./OldPricing";
import { PricingToggle } from "./PricingToggle";

export const metadata = createPageMetadata(page);

export default function CloudPricingPage() {
  return (
    <div className={pageStyles.page}>
      <main>
        <PricingToggle newPricing={<NewPricing />} oldPricing={<OldPricing />} />
      </main>
      <Footer />
    </div>
  );
}
