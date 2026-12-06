import { SiteMarketingHeader } from "@/components/site-marketing-header";
import { ArrowUpRight } from "lucide-react";
import { Anton } from "next/font/google";
import Image from "next/image";
import styles from "./Banner.module.css";
import laptop from "./laptop-192.webp";
import ps5 from "./ps5-192.webp";
import shiro from "./shiro-match.png";
import studio from "./studio-192.webp";
import vision from "./vision-192.webp";

const anton = Anton({ weight: "400", subsets: ["latin"] });

function BuildathonBanner() {
  return (
    <a
      className={styles.banner}
      aria-label="Burn the Chat. Join Buildathon to win a PS5 Pro bundle, MacBook Pro, Mac Studio or Apple Vision Pro."
      href="https://www.burnthechat.com/?utm_source=openui&utm_medium=banner&utm_campaign=burn_the_chat"
    >
      <span className={styles.leftPrizes}>
        <Image src={ps5} alt="" unoptimized />
        <Image src={vision} alt="" unoptimized />
      </span>
      <Image className={styles.shiro} src={shiro} width={48} height={48} alt="" loading="eager" />
      <span className={`${anton.className} ${styles.title}`}>
        Burn the <span className={styles.chat}>Chat</span>
      </span>
      <span className={styles.cta}>
        Join Buildathon
        <ArrowUpRight size={15} strokeWidth={2.5} aria-hidden />
      </span>
      <span className={styles.rightPrizes}>
        <Image src={laptop} alt="" unoptimized />
        <Image src={studio} alt="" unoptimized />
      </span>
    </a>
  );
}

export function Navbar() {
  return <SiteMarketingHeader borderMode="scroll" banner={<BuildathonBanner />} />;
}
