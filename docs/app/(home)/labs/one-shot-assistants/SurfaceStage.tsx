"use client";

import { Car, Check, Plane, Star } from "lucide-react";
import { Composer, palette, type Segment, Sentence } from "./Composer";
import styles from "./SurfaceStage.module.css";
import { useCycle } from "./useCycle";

/* Any surface: one phone in front, mid-request. "Take me to SFO in a" is
   typed and the ride options open over the bar; once Comfort is picked a
   "Comfort ride" chip lands in the bar, then the ride is booked and the bar
   clears. Behind
   it, a laptop cut by the left edge and a watch, plain white devices whose
   screens show the same bar and options in low fidelity. */

const SFO: Segment = { chip: "SFO", tone: "water", icon: Plane };
const RIDE: Segment = { chip: "Comfort ride", tone: "people", icon: Car };

const TYPED: Segment[] = ["Take me to ", SFO, " in a "];
const PICKED: Segment[] = [...TYPED, { ...RIDE, active: true }];

const RIDES = [
  { name: "Comfort", sub: "4 seats · 3 min away", price: "$48" },
  { name: "XL", sub: "6 seats · 6 min away", price: "$62" },
  { name: "Green", sub: "Electric · 5 min away", price: "$45" },
];

/* ---------- The phone ---------- */

function StatusBar() {
  return (
    <div className={styles.status}>
      <span className={styles.time}>9:41</span>
      <span className={styles.icons} aria-hidden="true">
        <svg viewBox="0 0 18 12" width="18" height="12">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg viewBox="0 0 16 12" width="16" height="12">
          <path d="M8 11.5 5.6 8.9a3.4 3.4 0 0 1 4.8 0Z" />
          <path
            d="M3.4 6.7a6.6 6.6 0 0 1 9.2 0M1.2 4.4a9.8 9.8 0 0 1 13.6 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        <svg viewBox="0 0 27 12" width="27" height="12">
          <rect
            x="0.5"
            y="0.5"
            width="23"
            height="11"
            rx="3.5"
            fill="none"
            stroke="currentColor"
            opacity="0.4"
          />
          <rect x="2" y="2" width="17" height="8" rx="2" />
          <path d="M25 4v4a2 2 0 0 0 0-4Z" opacity="0.4" />
        </svg>
      </span>
    </div>
  );
}

function RideMap() {
  return (
    <svg className={styles.map} viewBox="0 0 284 120" preserveAspectRatio="xMidYMid slice">
      <path className={styles.park} d="M-4 70 C30 58 52 82 84 74 L96 124 L-4 124Z" />
      <path
        className={styles.water}
        d="M210 -4 C200 30 232 52 222 86 C214 108 240 118 288 112 V-4Z"
      />
      <g className={styles.streets}>
        <path d="M-4 38 L288 22" />
        <path d="M60 -4 L92 124" />
        <path d="M150 -4 L138 124" />
        <path d="M-4 96 L210 84" />
      </g>
      <g className={styles.minor}>
        <path d="M-4 64 L170 54" />
        <path d="M110 -4 L118 124" />
        <path d="M188 -4 L196 124" />
      </g>
      <path className={styles.routeCase} d="M42 98 C70 94 96 88 116 70 S150 36 196 30 L246 22" />
      <path className={styles.route} d="M42 98 C70 94 96 88 116 70 S150 36 196 30 L246 22" />
      <circle className={styles.from} cx="42" cy="98" r="5" />
      <g className={styles.to}>
        <circle cx="246" cy="22" r="5" />
        <rect x="214" y="30" width="38" height="18" rx="5" />
        <text x="233" y="43" textAnchor="middle">
          SFO
        </text>
      </g>
    </svg>
  );
}

function RideOptions({ picked }: { picked: boolean }) {
  return (
    <>
      <div className={styles.sheetHead}>
        <span>Rides to SFO</span>
        <span>Leaving now</span>
      </div>
      {RIDES.map((ride, i) => (
        <div key={ride.name} className={styles.ride} data-sel={(picked && i === 0) || undefined}>
          <span className={styles.rideTile}>
            <Car aria-hidden="true" />
          </span>
          <span className={styles.rideText}>
            <b>{ride.name}</b>
            <span>{ride.sub}</span>
          </span>
          <span className={styles.ridePrice}>{ride.price}</span>
        </div>
      ))}
    </>
  );
}

function RideBooked() {
  return (
    <>
      <div className={styles.sheetHead}>
        <span className={styles.ok}>
          <Check aria-hidden="true" />
          Ride booked
        </span>
        <span>Comfort · $48</span>
      </div>
      <div className={styles.driver}>
        <span
          className={styles.avatar}
          style={{ backgroundImage: "url(/one-shot-assistants/img/p-maya.jpg)" }}
        />
        <span className={styles.rideText}>
          <b>Maya · Toyota Camry</b>
          <span className={styles.rating}>
            <Star aria-hidden="true" />
            4.9 · 8KZW214
          </span>
        </span>
      </div>
      <div className={styles.trip}>
        <span>
          <i />
          Pickup in 3 min
        </span>
        <span>
          <i data-end />
          SFO, Terminal 2
        </span>
      </div>
    </>
  );
}

function Keyboard() {
  const rows = ["qwertyuiop", "asdfghjkl"];
  return (
    <div className={styles.keyboard} aria-hidden="true">
      <div className={styles.suggest}>
        <span>SFO</span>
        <span>Terminal 2</span>
        <span>airport</span>
      </div>
      {rows.map((row) => (
        <div key={row} className={styles.keys}>
          {row.split("").map((k) => (
            <span key={k}>{k}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

/* 0: booked (rest), 1: typed up to the ride, the options open, 2: Comfort
   picked, its chip in the bar. */
function Phone({ step }: { step: number }) {
  const booked = step === 0;
  return (
    <div className={styles.phone}>
      <span className={styles.btn} data-b="action" />
      <span className={styles.btn} data-b="up" />
      <span className={styles.btn} data-b="down" />
      <span className={styles.btn} data-b="side" />
      <div className={styles.bezel}>
        <div className={`${styles.screen} ${palette}`}>
          <StatusBar />
          <RideMap />
          <div className={styles.sheet}>
            <div className={styles.sheetStep} data-on={!booked || undefined}>
              <RideOptions picked={step === 2} />
            </div>
            <div className={styles.sheetStep} data-on={booked || undefined}>
              <RideBooked />
            </div>
          </div>
          {/* Once booked, the request has been sent and the bar is empty again. */}
          <Composer className={styles.request} sendState={booked ? "empty" : undefined}>
            <Sentence segments={booked ? [] : step === 1 ? TYPED : PICKED} caret={!booked} />
          </Composer>
          <Keyboard />
        </div>
      </div>
    </div>
  );
}

/* ---------- The surfaces behind: white, partly hidden ---------- */

/* A low-fidelity picker for the screens behind: a heading line and three
   option rows (a tile, a label, a price), the first one picked. */
function LoFiPicker({ className }: { className: string }) {
  return (
    <div className={`${styles.lofiPicker} ${className}`}>
      <span className={styles.lofiHead} />
      {[0, 1, 2].map((i) => (
        <span key={i} className={styles.lofiRow} data-sel={i === 0 || undefined}>
          <i />
          <i />
          <i />
        </span>
      ))}
    </div>
  );
}

/* A low-fidelity input bar for the screens behind: a word, two chips and a
   send button, drawn as plain shapes. */
function LoFiBar({ className }: { className: string }) {
  return (
    <div className={`${styles.lofi} ${className}`}>
      <i />
      <i data-c="water" />
      <i data-c="people" />
      <b />
    </div>
  );
}

function Laptop() {
  return (
    <div className={styles.laptop}>
      <div className={styles.lid}>
        <span className={styles.cam} />
        <div className={styles.glass}>
          <LoFiPicker className={styles.laptopPicker} />
          <LoFiBar className={styles.laptopBar} />
        </div>
      </div>
      <div className={styles.base}>
        <span className={styles.notch} />
      </div>
    </div>
  );
}

function Watch() {
  return (
    <div className={styles.watch}>
      <span className={styles.band} data-b="top" />
      <span className={styles.band} data-b="bottom" />
      <span className={styles.crown} />
      <span className={styles.sideBtn} />
      <div className={styles.case}>
        <div className={styles.glass}>
          <LoFiPicker className={styles.watchPicker} />
          <LoFiBar className={styles.watchBar} />
        </div>
      </div>
    </div>
  );
}

const HOLDS = [3800, 1200, 1800] as const;

export function SurfaceStage() {
  const [ref, step] = useCycle<HTMLDivElement>(3, HOLDS);
  return (
    <div
      ref={ref}
      className={styles.stage}
      role="img"
      aria-label="A phone books a ride to SFO from one sentence, with a laptop and a watch behind it"
    >
      <div className={styles.scene}>
        <div className={`${styles.behind} ${palette}`} aria-hidden="true">
          <Laptop />
          <Watch />
        </div>
        <Phone step={step} />
      </div>
    </div>
  );
}
