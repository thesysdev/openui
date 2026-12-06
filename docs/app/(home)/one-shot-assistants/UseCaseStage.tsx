"use client";

import { Footprints, Minus, Plus, Ruler, Soup, Star, Store } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Composer, palette, type Segment, Sentence } from "./Composer";
import styles from "./UseCaseStage.module.css";
import { useCycle } from "./useCycle";

/* Any use case: one sentence in the bar, and above it the picker its last
   phrase opens, as in the hero reel. The sentence is typed up to that phrase,
   the picker opens, and the chip lands only once its option is picked.
   Shopping and food take turns. */

const st = (i: number) => ({ "--i": i }) as CSSProperties;

function SizePicker({ picked }: { picked: boolean }) {
  const sizes = ["8", "8.5", "9", "9.5", "10", "10.5", "11", "12"];
  const swatches = [
    { name: "Ember", color: "#e0553a" },
    { name: "Slate", color: "#5b6472" },
    { name: "Sand", color: "#cdb895" },
    { name: "Moss", color: "#5f7d55" },
  ];
  return (
    <div className={styles.panel} style={{ "--c": "var(--c-date)" } as CSSProperties}>
      <div className={`${styles.head} ${styles.st}`} style={st(0)}>
        <span className={styles.headTile}>
          <Ruler aria-hidden="true" />
        </span>
        <span className={styles.headText}>
          <b>Size</b>
          <span>Cloudrunner 2 · US men’s</span>
        </span>
        <span className={styles.headNote}>Fits true to size</span>
      </div>
      <div className={styles.sizes}>
        {sizes.map((size, i) => (
          <span
            key={size}
            className={`${styles.size} ${styles.st}`}
            data-sel={(picked && size === "10") || undefined}
            data-out={size === "11" || undefined}
            style={st(i + 1)}
          >
            {size}
          </span>
        ))}
      </div>
      <div className={`${styles.foot} ${styles.st}`} style={st(9)}>
        <span className={styles.swatches}>
          {swatches.map((s, i) => (
            <i
              key={s.name}
              data-sel={i === 0 || undefined}
              style={{ "--s": s.color } as CSSProperties}
              title={s.name}
            />
          ))}
          <span>Ember</span>
        </span>
        <span className={styles.matches}>
          <i />
          18 in stock
        </span>
      </div>
    </div>
  );
}

function DishPicker({ picked }: { picked: boolean }) {
  const dishes = [
    { name: "Spicy miso ramen", sub: "Chili oil · chashu · soft egg", price: "$16", tone: "stay" },
    { name: "Tantanmen", sub: "Sesame · ground pork", price: "$17", tone: "budget" },
    { name: "Dan dan noodles", sub: "Sichuan pepper · peanuts", price: "$14", tone: "kid" },
  ];
  return (
    <div className={styles.panel} style={{ "--c": "var(--c-stay)" } as CSSProperties}>
      <div className={`${styles.head} ${styles.st}`} style={st(0)}>
        <span className={styles.headTile} style={{ "--c": "var(--c-park)" } as CSSProperties}>
          <Store aria-hidden="true" />
        </span>
        <span className={styles.headText}>
          <b>Menya Kaze</b>
          <span>Ramen · 20 min · 0.6 mi</span>
        </span>
        <span className={`${styles.headNote} ${styles.rating}`}>
          <Star aria-hidden="true" />
          4.8
        </span>
      </div>
      <ul className={styles.dishes}>
        {dishes.map((dish, i) => (
          <li
            key={dish.name}
            className={`${styles.dish} ${styles.st}`}
            data-sel={(picked && i === 0) || undefined}
            style={{ ...st(i + 1), "--t": `var(--c-${dish.tone})` } as CSSProperties}
          >
            <span className={styles.dishTile}>
              <Soup aria-hidden="true" />
            </span>
            <span className={styles.dishText}>
              <b>{dish.name}</b>
              <span>{dish.sub}</span>
            </span>
            {picked && i === 0 && (
              <span className={styles.stepper}>
                <span>
                  <Minus aria-hidden="true" />
                </span>
                <b>2</b>
                <span>
                  <Plus aria-hidden="true" />
                </span>
              </span>
            )}
            <span className={styles.price}>{dish.price}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CASES: {
  id: string;
  label: string;
  sentence: Segment[];
  picker: (picked: boolean) => ReactNode;
}[] = [
  {
    id: "shopping",
    label: "Buy running shoes in size 10",
    sentence: [
      "Buy ",
      { chip: "running shoes", tone: "stay", icon: Footprints },
      " in ",
      { chip: "size 10", tone: "date", icon: Ruler, active: true },
    ],
    picker: (picked) => <SizePicker picked={picked} />,
  },
  {
    id: "food",
    label: "From Menya Kaze, order two spicy noodles",
    sentence: [
      "From ",
      { chip: "Menya Kaze", tone: "park", icon: Store },
      ", order two ",
      { chip: "spicy noodles", tone: "stay", icon: Soup, active: true },
    ],
    picker: (picked) => <DishPicker picked={picked} />,
  },
];

/* The sentence as typed so far: everything before the active phrase. */
const typed = (sentence: Segment[]): Segment[] =>
  sentence.slice(
    0,
    sentence.findIndex((s) => typeof s !== "string" && s.active),
  );

/* Each case opens typed up to its last phrase with the picker open, then the
   pick lands the chip. Step 0, shopping picked, is the resting state. */
const STEPS = [
  { at: 0, picked: true },
  { at: 1, picked: false },
  { at: 1, picked: true },
  { at: 0, picked: false },
];
const HOLDS = [4000, 1100, 4000, 1100];

export function UseCaseStage() {
  const [ref, step] = useCycle<HTMLDivElement>(STEPS.length, HOLDS);
  const { at: index, picked } = STEPS[step];
  return (
    <div
      ref={ref}
      className={styles.stage}
      role="img"
      aria-label={`One sentence per task, with its picker open: ${CASES.map((c) => c.label).join("; ")}`}
    >
      <div className={`${styles.scene} ${palette}`}>
        {CASES.map((c, i) => {
          /* A case keeps its picked state while it is hidden. */
          const done = i !== index || picked;
          return (
            <div key={c.id} className={styles.case} data-on={i === index || undefined}>
              <div className={styles.pickerArea}>{c.picker(done)}</div>
              <Composer className={styles.bar}>
                <Sentence segments={done ? c.sentence : typed(c.sentence)} caret={!done} />
              </Composer>
            </div>
          );
        })}
      </div>
    </div>
  );
}
