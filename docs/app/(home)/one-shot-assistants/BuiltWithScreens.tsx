"use client";

import { House, Mountain, Star } from "lucide-react";
import { type CSSProperties, useLayoutEffect, useRef } from "react";
import styles from "./BuiltWith.module.css";
import { Composer, palette, type Segment, Sentence } from "./Composer";
import { useCycle } from "./useCycle";

/* The two windows in the Built with cards. Both hold the same input bar in
   the same place; what happens above it is the half of the stack the card is
   about. Each loops while on screen and rests on its finished state. */

const st = (i: number) => ({ "--i": i }) as CSSProperties;

/* ---------- OpenUI: the options, rendered ---------- */

const HOTELS = [
  { name: "Granite Hall Hotel", area: "Yosemite Village", rating: "4.6", price: 438 },
  { name: "Merced Riverside Inn", area: "El Portal", rating: "4.4", price: 289 },
  { name: "Big Meadow Hotel", area: "Foresta", rating: "4.5", price: 342 },
  { name: "Sentinel House", area: "Curry Village", rating: "4.7", price: 415 },
];

const YOSEMITE_CHIP: Segment = { chip: "Yosemite", tone: "park", icon: Mountain };

/* "hotel" stays plain text while its options render, and turns into a chip
   once they are in. */
const FIND: Segment[] = [
  "Find a ",
  { chip: "hotel", tone: "stay", icon: House, active: true },
  " near ",
  YOSEMITE_CHIP,
];
const FIND_TYPED: Segment[] = ["Find a hotel near ", YOSEMITE_CHIP];

/* 0: rendered (the resting state), 1: skeletons shimmering. */
export function RenderScreen() {
  const [ref, step] = useCycle<HTMLDivElement>(2, [3600, 1700]);
  const ready = step === 0;
  return (
    <div ref={ref} className={styles.window}>
      <div
        className={`${styles.canvas} ${styles.screen} ${palette}`}
        data-ready={ready || undefined}
      >
        <div className={styles.label}>
          <span className={styles.status}>
            {ready ? <i className={styles.dot} /> : <i className={styles.spin} />}
            {ready ? "4 stays near Yosemite" : "Rendering stays…"}
          </span>
          <span className={styles.labelNote}>From your design system</span>
        </div>
        <div className={styles.hotels}>
          {HOTELS.map((hotel, i) => (
            <div key={hotel.name} className={styles.hotel} style={st(i)}>
              <div className={styles.skeleton} aria-hidden="true">
                <i />
                <i />
                <i />
              </div>
              <div className={styles.hotelBody}>
                <div
                  className={styles.hotelPhoto}
                  style={{ backgroundImage: `url(/one-shot-assistants/img/hotel-${i + 1}.jpg)` }}
                />
                <div className={styles.hotelRow}>
                  <b>{hotel.name}</b>
                  <span>${hotel.price}</span>
                </div>
                <div className={styles.hotelMeta}>
                  <span>{hotel.area}</span>
                  <span className={styles.rating}>
                    <Star aria-hidden="true" />
                    {hotel.rating}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
        <Composer className={styles.bar}>
          <Sentence segments={ready ? FIND : FIND_TYPED} />
        </Composer>
      </div>
    </div>
  );
}

/* ---------- Intent-1: a phrase, looked up as it is typed ---------- */

/* What runs behind the bar to turn "Yos" into the right place, drawn as grey
   background: calls and their results on the left, the catalog it searches
   on the right. `at` is the step a line appears on (1 typing, 2 searching,
   3 ranking, 4 the answer). */
const CALLS: { text: string; at: number; call?: boolean }[] = [
  { text: 'intent.parse("Book a cabin near Yos")', at: 1, call: true },
  { text: "  action   book_stay           0.97", at: 1 },
  { text: '  slots    stay: cabin  place: "Yos…"', at: 1 },
  { text: 'catalog.places.search({ q: "Yos" })', at: 2, call: true },
  { text: "  scanned 12,480 places in 38 ms", at: 2 },
  { text: "user.context()", at: 2, call: true },
  { text: "  home: San Francisco  last: Sierra", at: 2 },
  { text: "rank(matches, context)", at: 3, call: true },
  { text: "  → Yosemite National Park   0.98", at: 4 },
  { text: 'ui.resolve("Yos", "park/yosemite")', at: 4, call: true },
];

/* The line holding the answer. */
const RESULT_LINE = 8;

const PLACES = [
  { name: "Yosemite National Park", kind: "park", score: "0.98" },
  { name: "Yosemite West", kind: "area", score: "0.71" },
  { name: "Yosemite Valley", kind: "valley", score: "0.64" },
  { name: "Yosemite Falls", kind: "trail", score: "0.52" },
  { name: "Yountville", kind: "town", score: "0.31" },
  { name: "York Peak", kind: "peak", score: "0.22" },
  { name: "Yost Lake", kind: "lake", score: "0.18" },
  { name: "Yuba River", kind: "river", score: "0.12" },
];

/* 0: resolved (the resting state), 1: typing "Yos", 2: searching the
   catalog, 3: ranking, 4: the code comes together into the chip. */
const INTENT_HOLDS = [3400, 1000, 1400, 1100, 1400] as const;
const YOSEMITE: Segment = { chip: "Yosemite", tone: "park", icon: Mountain };

export function IntentScreen() {
  const [ref, step] = useCycle<HTMLDivElement>(INTENT_HOLDS.length, INTENT_HOLDS);
  const canvasRef = useRef<HTMLDivElement>(null);
  const resolved = step === 0;
  const flowing = step === 4;
  const order = resolved ? 5 : step;

  /* Before the gather paints, give every line of code the way to the chip's
     place in the bar, centre to centre, in canvas pixels, and its turn. */
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const to = canvas?.querySelector<HTMLElement>(`.${styles.bar} [data-c="park"]`);
    if (!flowing || !canvas || !to) return;
    const c = canvas.getBoundingClientRect();
    /* The canvas is 1200px wide, or 640px on small phones. */
    const k = c.width / canvas.offsetWidth;
    const t = to.getBoundingClientRect();
    const tx = t.left + t.width / 2;
    const ty = t.top + t.height / 2;
    canvas.querySelectorAll<HTMLElement>(`.${styles.backend} li`).forEach((li, i) => {
      const r = li.getBoundingClientRect();
      li.style.setProperty("--dx", `${(tx - (r.left + r.width / 2)) / k}px`);
      li.style.setProperty("--dy", `${(ty - (r.top + r.height / 2)) / k}px`);
      li.style.setProperty("--g", String(i));
    });
  }, [flowing]);

  const sentence: Segment[] = [
    "Book a ",
    { chip: "cabin", tone: "stay", icon: House },
    " near ",
    resolved || flowing ? YOSEMITE : "Yos",
  ];

  return (
    <div ref={ref} className={styles.window}>
      <div ref={canvasRef} className={`${styles.canvas} ${palette}`} data-step={step}>
        <div className={styles.backend} aria-hidden="true">
          <ol className={styles.calls}>
            {CALLS.map((line, i) => (
              <li
                key={line.text}
                data-on={order >= line.at || undefined}
                data-call={line.call || undefined}
                data-result={i === RESULT_LINE || undefined}
              >
                {line.text}
              </li>
            ))}
          </ol>
          <div className={styles.catalog} data-on={order >= 2 || undefined}>
            <div className={styles.catalogHead}>
              <span>places</span>
              <span>12,480</span>
            </div>
            <ul>
              {PLACES.map((place, i) => (
                <li key={place.name} style={st(i)} data-top={(order >= 4 && i === 0) || undefined}>
                  <span>{place.name}</span>
                  <span>{place.kind}</span>
                  <span>{order >= 3 ? place.score : "··"}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Composer className={styles.bar}>
          <Sentence segments={sentence} caret={!resolved && !flowing} />
        </Composer>
      </div>
    </div>
  );
}
