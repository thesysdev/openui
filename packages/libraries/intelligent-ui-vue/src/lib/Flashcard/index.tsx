import type { VNodeChild } from "vue";
import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { Flashcard as FlashcardView, word } from "../../components/Flashcard/Flashcard";
import { bind } from "../bind";
import { renderSlot } from "../slot";

export const Flashcard = bind(definitions.Flashcard, (p) => {
  // Plain text is the card's word, drawn large; anything else renders as it is.
  const face = (value: unknown) => {
    const shown = typeof value === "object" ? renderSlot(value, p.renderNode) : value;
    return ["string", "number", "boolean"].includes(typeof shown)
      ? word(String(shown))
      : (shown as VNodeChild);
  };
  // A new card opens on its front; element backs can hold live content, so they don't count.
  const cardKey = (front: unknown, back: unknown) =>
    JSON.stringify([front, typeof back === "object" ? null : back]);
  return () => (
    <FlashcardView resetKey={cardKey(p.props.front, p.props.back)} hint={str(p.props.hint)}>
      {{ front: () => face(p.props.front), back: () => face(p.props.back) }}
    </FlashcardView>
  );
});
