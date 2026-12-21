"use client";

import { Check, House, Mountain } from "lucide-react";
import type { CSSProperties } from "react";
import { Composer, palette, type Segment, Sentence } from "./Composer";
import styles from "./OneLineDemo.module.css";
import { useCycle } from "./useCycle";

/* The answer card's picture: one request typed into the bar phrase by
   phrase. "Book a" opens the kind of stay, "near" opens the park; each chip
   lands only once its option is picked. Then enter: the stay is booked and
   the bar clears. It rests on the booked state, which also stands alone
   with reduced motion. */

const st = (i: number) => ({ "--i": i }) as CSSProperties;

const CABIN: Segment = { chip: "cabin", tone: "stay", icon: House };
const PARK: Segment = { chip: "Yosemite", tone: "park", icon: Mountain };
const active = (s: Segment): Segment => (typeof s === "string" ? s : { ...s, active: true });

const STAYS = [
  { name: "Cabin", img: "cabin-5" },
  { name: "Hotel", img: "hotel-2" },
  { name: "Lodge", img: "cabin-4" },
];

const PARKS = [
  { name: "Yosemite", img: "park-yosemite" },
  { name: "Zion", img: "park-zion" },
  { name: "Glacier", img: "park-glacier" },
];

function Head({ title, note }: { title: string; note: string }) {
  return (
    <div className={`${styles.head} ${styles.st}`} style={st(0)}>
      <b>{title}</b>
      <span>{note}</span>
    </div>
  );
}

function Tiles({ items, selected }: { items: { name: string; img: string }[]; selected: number }) {
  return (
    <div className={styles.tiles}>
      {items.map((item, i) => (
        <div
          key={item.name}
          className={`${styles.tile} ${styles.st}`}
          data-sel={i === selected || undefined}
          style={st(i + 1)}
        >
          <div
            className={styles.photo}
            style={{ backgroundImage: `url(/one-shot-assistants/img/${item.img}.jpg)` }}
          >
            {i === selected && (
              <span className={styles.tick}>
                <Check aria-hidden="true" strokeWidth={3} />
              </span>
            )}
          </div>
          <div className={styles.tileText}>
            <b>{item.name}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

/* The sentence builds in order: the lead-in is typed, its picker opens, an
   option is picked, and only then does its chip land. 0: booked (rest),
   1: "Book a" typed, 2: Cabin picked, 3: "near" typed, 4: Yosemite picked,
   5: ready to send, 6: sent, booking. */
const HOLDS = [3400, 900, 1000, 900, 1000, 700, 900] as const;

export function OneLineDemo() {
  const [ref, step] = useCycle<HTMLDivElement>(HOLDS.length, HOLDS);
  const done = step === 0;
  const sending = step === 6;
  const typing = step >= 1 && step <= 4;

  /* Once booked, the request has been sent and the bar is empty again. */
  const sentence: Segment[] = done
    ? []
    : step === 1
      ? ["Book a "]
      : step === 2
        ? ["Book a ", active(CABIN)]
        : step === 3
          ? ["Book a ", CABIN, " near "]
          : step === 4
            ? ["Book a ", CABIN, " near ", active(PARK)]
            : ["Book a ", CABIN, " near ", PARK];

  /* The stay picker for steps 1 and 2, the park picker from step 3 on, so
     neither re-enters while its option is picked. */
  const panel = step === 0 ? 0 : step <= 2 ? 1 : 2;

  return (
    <div
      ref={ref}
      className={`${styles.canvas} ${palette}`}
      data-step={step}
      role="img"
      aria-label="Book a cabin near Yosemite, typed as one line and booked: Black Oak A-frame, $824"
    >
      <div className={styles.area}>
        <div key={panel} className={styles.panel} data-sending={sending || undefined}>
          {panel === 0 && (
            <div className={styles.done}>
              <div
                className={`${styles.donePhoto} ${styles.st}`}
                style={{ ...st(0), backgroundImage: "url(/one-shot-assistants/img/cabin-1.jpg)" }}
              />
              <div className={styles.doneText}>
                <span className={`${styles.booked} ${styles.st}`} style={st(1)}>
                  <Check aria-hidden="true" strokeWidth={3} />
                  Booked
                </span>
                <b className={styles.st} style={st(2)}>
                  Black Oak A-frame
                </b>
                <span className={`${styles.doneMeta} ${styles.st}`} style={st(3)}>
                  <span className={styles.doneWhere}>Yosemite West · </span>Dec 11 to 13 · 2 nights
                </span>
              </div>
              <b className={`${styles.total} ${styles.st}`} style={st(4)}>
                $824
              </b>
            </div>
          )}
          {panel === 1 && (
            <>
              <Head title="What kind of stay?" note="Popular in winter" />
              <Tiles items={STAYS} selected={step === 2 ? 0 : -1} />
            </>
          )}
          {panel === 2 && (
            <>
              <Head title="Near which park?" note="12 with cabins" />
              <Tiles items={PARKS} selected={step >= 4 ? 0 : -1} />
            </>
          )}
        </div>
      </div>
      <Composer
        className={styles.bar}
        sendState={done ? "empty" : sending ? "sending" : step === 5 ? "ready" : undefined}
        send={sending ? <i className={styles.spin} /> : undefined}
      >
        <Sentence segments={sentence} caret={typing} />
      </Composer>
    </div>
  );
}
