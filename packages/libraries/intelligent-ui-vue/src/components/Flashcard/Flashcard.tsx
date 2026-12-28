import { clsx } from "clsx";
import { defineComponent, shallowRef, watch, type SlotsType } from "vue";
import { flashcardStyles, names } from "../../common/components/Flashcard/flashcard.styles";
import { inline } from "../../common/components/Markdown/parse";
import { style } from "../../vue/style";
import { drawInline } from "../Markdown/inline";

// A word this long can be wider than a card on a phone, so it may break inside.
const LONG_WORD = /\S{16,}/;

const INTERACTIVE =
  "button, a[href], input, select, textarea, label, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=slider]";

/** A word or phrase on a card, in large type, with **bold** and the like. */
export const word = (text: string) => (
  <span
    class={clsx(flashcardStyles.word, names.word)}
    style={LONG_WORD.test(text) ? style({ overflowWrap: "anywhere" }) : undefined}
  >
    {drawInline(inline(text))}
  </span>
);

/** A card that flips between front and back when tapped. */
export const Flashcard = defineComponent({
  name: "Flashcard",
  props: {
    /** Under the front (default "Tap to flip"). */
    hint: String,
    /** When it changes, the card turns back to its front, unless focus is inside the card. */
    resetKey: String,
  },
  slots: Object as SlotsType<{ front: void; back: void }>,
  setup(props, { slots }) {
    const flipped = shallowRef(false);
    const root = shallowRef<HTMLElement>();
    const flip = () => (flipped.value = !flipped.value);
    // A change made from inside the card (typing, a slider) is not a new card.
    watch(
      () => props.resetKey,
      () => {
        const active = document.activeElement;
        if (active === root.value || !root.value?.contains(active)) flipped.value = false;
      },
    );
    return () => (
      // Not a <button>: a face may hold Buttons, and a button cannot contain one.
      <div
        ref={root}
        role="button"
        tabindex={0}
        class={clsx(flashcardStyles.root, names.root)}
        aria-pressed={flipped.value}
        onClick={({ target, currentTarget }) => {
          // A button or link on a face does its own job without turning the card.
          if ((target as Element).closest(INTERACTIVE) === currentTarget) flip();
        }}
        onKeydown={(event) => {
          const { target, currentTarget, key } = event;
          if (target !== currentTarget || (key !== "Enter" && key !== " ")) return;
          event.preventDefault();
          flip();
        }}
      >
        <span class={clsx(flashcardStyles.inner, names.inner)}>
          <span
            class={clsx(flashcardStyles.face, names.face, flashcardStyles.front, names.side.front)}
            aria-hidden={flipped.value}
          >
            {slots.front?.()}
            <span class={clsx(flashcardStyles.hint, names.hint)}>
              {props.hint || "Tap to flip"}
            </span>
          </span>
          <span
            class={clsx(flashcardStyles.face, names.face, flashcardStyles.back, names.side.back)}
            aria-hidden={!flipped.value}
          >
            {slots.back?.()}
          </span>
        </span>
      </div>
    );
  },
});
