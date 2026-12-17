import type { KeyboardEvent } from "react";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** In a radiogroup, arrow keys move to and pick the next option, Home and End the ends, as native radios do. */
export function moveRadio(event: KeyboardEvent<HTMLElement>) {
  // Alt+Left is the browser's Back, and Ctrl or Cmd with an arrow belong to the browser too.
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const radios = [
    ...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]:not(:disabled)'),
  ];
  const at = radios.indexOf(event.target as HTMLElement);
  if (at < 0) return;
  let to: number;
  if (event.key in STEP) {
    const flip =
      event.key.startsWith("ArrowL") || event.key.startsWith("ArrowR")
        ? getComputedStyle(event.currentTarget).direction === "rtl"
        : false;
    to = at + STEP[event.key]! * (flip ? -1 : 1);
  } else if (event.key === "Home") to = 0;
  else if (event.key === "End") to = radios.length - 1;
  else return;
  event.preventDefault();
  const next = radios[(to + radios.length) % radios.length]!;
  next.focus();
  next.click();
}
