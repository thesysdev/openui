import { SiteMarketingHeader } from "@/components/site-marketing-header";
import { ArrowUpRight } from "lucide-react";
import { Anton } from "next/font/google";
import Image from "next/image";
import styles from "./Banner.module.css";
import shiro from "./shiro-match.png";

const anton = Anton({ weight: "400", subsets: ["latin"] });

function BuildathonBanner() {
  return (
    <a
      className={styles.banner}
      aria-label="Burn the Chat. Join Buildathon to win a PS5 Pro bundle, MacBook Pro, Mac Studio or Apple Vision Pro."
      href="https://www.burnthechat.com/?utm_source=openui&utm_medium=banner&utm_campaign=burn_the_chat"
    >
      <span className={styles.leftFire} aria-hidden="true" />
      <Image className={styles.shiro} src={shiro} width={48} height={48} alt="" loading="eager" />
      <span className={`${anton.className} ${styles.title}`}>
        Burn the <span className={styles.chat}>Chat</span>
      </span>
      <span className={styles.cta}>
        Join Buildathon
        <ArrowUpRight size={15} strokeWidth={2.5} aria-hidden />
      </span>
      <span className={styles.rightFire} aria-hidden="true" />
    </a>
  );
}

export function Navbar() {
  return <SiteMarketingHeader borderMode="scroll" banner={<BuildathonBanner />} />;
}
