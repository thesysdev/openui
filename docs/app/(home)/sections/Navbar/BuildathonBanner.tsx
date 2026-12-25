import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import styles from "./Banner.module.css";
import shiro from "./shiro-match.png";

const winnersUrl =
  "https://www.burnthechat.com/?utm_source=openui&utm_medium=banner&utm_campaign=burn_the_chat#winners";

export function BuildathonBanner({ titleFont }: { titleFont: string }) {
  return (
    <a className={styles.banner} href={winnersUrl}>
      <span className={styles.leftFire} aria-hidden="true" />
      <Image className={styles.shiro} src={shiro} width={48} height={48} alt="" loading="eager" />
      <span className={`${titleFont} ${styles.title}`}>
        Burn the <span className={styles.chat}>Chat</span>
      </span>
      <span className={styles.cta}>
        Winners announced
        <ArrowUpRight size={15} strokeWidth={2.5} aria-hidden />
      </span>
      <span className={styles.rightFire} aria-hidden="true" />
    </a>
  );
}
