"use client";

import clsx from "clsx";
import { useState, type ReactNode } from "react";
import { inline } from "../Markdown/markdownBlocks";
import { flashcardStyles, names } from "./flashcard.styles";

export interface FlashcardProps {
  /** A word or phrase (in large type, with **bold** and the like), or any content. */
  front: ReactNode;
  back: ReactNode;
  /** Under the front (default "Tap to flip"). */
  hint?: string;
}

// A word this long can be wider than a card on a phone, so it may break inside.
const LONG_WORD = /\S{16,}/;

const INTERACTIVE =
  "button, a[href], input, select, textarea, label, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=slider]";

/** A card that flips between front and back when tapped. */
export function Flashcard({ front, back, hint }: FlashcardProps) {
  const [flipped, setFlipped] = useState(false);
  const face = (value: ReactNode) =>
    typeof value === "string" ? (
      <span
        className={clsx(flashcardStyles.word, names.word)}
        style={LONG_WORD.test(value) ? { overflowWrap: "anywhere" } : undefined}
      >
        {inline(value)}
      </span>
    ) : (
      value
    );
  return (
    // Not a <button>: a face may hold Buttons, and a button cannot contain one.
    <div
      role="button"
      tabIndex={0}
      className={clsx(flashcardStyles.root, names.root)}
      aria-pressed={flipped}
      onClick={(e) => {
        // A button or link on a face does its own job without turning the card.
        const inner = (e.target as Element).closest(INTERACTIVE);
        if (inner && inner !== e.currentTarget) return;
        setFlipped(!flipped);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault();
        setFlipped(!flipped);
      }}
    >
      <span className={clsx(flashcardStyles.inner, names.inner)}>
        <span
          className={clsx(
            flashcardStyles.face,
            names.face,
            flashcardStyles.front,
            names.side.front,
          )}
          aria-hidden={flipped}
        >
          {face(front)}
          <span className={clsx(flashcardStyles.hint, names.hint)}>{hint || "Tap to flip"}</span>
        </span>
        <span
          className={clsx(flashcardStyles.face, names.face, flashcardStyles.back, names.side.back)}
          aria-hidden={!flipped}
        >
          {face(back)}
        </span>
      </span>
    </div>
  );
}
