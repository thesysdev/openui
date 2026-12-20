import { SiteMarketingHeader } from "@/components/site-marketing-header";
import { Anton } from "next/font/google";
import { BuildathonBanner } from "./BuildathonBanner";

const anton = Anton({ weight: "400", subsets: ["latin"] });

export function Navbar() {
  return (
    <SiteMarketingHeader
      borderMode="scroll"
      banner={<BuildathonBanner titleFont={anton.className} />}
    />
  );
}
