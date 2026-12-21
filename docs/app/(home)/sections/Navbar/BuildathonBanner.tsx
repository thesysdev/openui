"use client";

import { ArrowUpRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import styles from "./Banner.module.css";
import shiro from "./shiro-match.png";

// 11:59 PM Pacific on Dec 20 and Dec 21, matching the buildathon config.
const entriesClose = Date.parse("2026-12-20T23:59:00-08:00");
const countdownStarts = entriesClose - 24 * 60 * 60 * 1000;
const votingCloses = Date.parse("2026-12-21T23:59:00-08:00");
const tracking = "?utm_source=openui&utm_medium=banner&utm_campaign=burn_the_chat";
const eventUrl = "https://www.burnthechat.com/";
const units = ["hours", "minutes", "seconds"] as const;

function TimeSlots({ ms, voting }: { ms: number; voting: boolean }) {
  const seconds = Math.ceil(ms / 1000);
  const values = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const remaining = values
    .map((n, i) => n + " " + (n === 1 ? units[i].slice(0, -1) : units[i]))
    .join(", ");
  return (
    <span
      role="timer"
      className={styles.timer}
      aria-label={(voting ? "Voting ends in " : "Entries close in ") + remaining}
    >
      {units.map((unit, i) => (
        <span key={unit} className={styles.slot} aria-hidden="true">
          <b>{String(values[i]).padStart(2, "0")}</b>
        </span>
      ))}
    </span>
  );
}

export function BuildathonBanner({ titleFont }: { titleFont: string }) {
  // Keep pre-rendered pages valid regardless of the day they're hydrated.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      window.clearTimeout(timer);
      const time = Date.now();
      setNow(time);
      if (document.hidden || time >= votingCloses) return;
      timer = window.setTimeout(update, 1000 - (time % 1000));
    };
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  const voting = now !== null && now >= entriesClose;
  const closed = now !== null && now >= votingCloses;
  const deadline = voting ? votingCloses : entriesClose;
  const action = now === null ? "View event" : closed ? "See builds" : voting ? "Vote" : "Enter";
  const href =
    eventUrl +
    (voting ? "leaderboard/" : "") +
    tracking +
    (now !== null && !voting ? "&enter=1" : "");

  return (
    <a className={styles.banner} href={href}>
      <span className={styles.leftFire} aria-hidden="true" />
      <Image className={styles.shiro} src={shiro} width={48} height={48} alt="" loading="eager" />
      <span className={`${titleFont} ${styles.title}`}>
        Burn the <span className={styles.chat}>Chat</span>
      </span>
      {now !== null && now >= countdownStarts && !closed && (
        <TimeSlots ms={deadline - now} voting={voting} />
      )}
      <span className={styles.cta}>
        {action}
        <ArrowUpRight size={15} strokeWidth={2.5} aria-hidden />
      </span>
      <span className={styles.rightFire} aria-hidden="true" />
    </a>
  );
}
