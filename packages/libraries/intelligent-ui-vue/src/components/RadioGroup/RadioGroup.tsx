import { clsx } from "clsx";
import { RadioGroupItem, RadioGroupRoot } from "reka-ui";
import { defineComponent, nextTick, shallowRef, type PropType } from "vue";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { inline } from "../../common/components/Markdown/parse";
import { names, radioGroupStyles } from "../../common/components/RadioGroup/radioGroup.styles";
import type { Choice } from "../../common/lib/options";
import { baseOptionCards, baseRadioGroup, baseRadioItem } from "../../common/react-components";
import { moveRadio } from "../../common/shared/radioKeys";
import { useUniqueId } from "../../vue/id";
import { optionalBoolean, text } from "../../vue/props";
import { fieldError, requiredMark } from "../Field/Field";
import { drawInline } from "../Markdown/inline";

const { radioGroupStyles: group, names: groupNames } = baseRadioGroup;
const { radioItemStyles: item, names: itemNames } = baseRadioItem;
const { optionCardsStyles: cards, names: cardNames } = baseOptionCards;

const dot = () => (
  <svg width={16} height={16} fill="none" viewBox="0 0 16 16" class={clsx(item.svg, itemNames.svg)}>
    <path
      fill="currentColor"
      d="M1 8a7 7 0 1 1 14 0A7 7 0 0 1 1 8Z"
      class={clsx(item.path, itemNames.path)}
    />
    <path
      stroke="currentColor"
      d="M1.5 8a6.5 6.5 0 1 1 13 0 6.5 6.5 0 0 1-13 0Z"
      class={clsx(item.border, itemNames.border)}
    />
    <path
      fill="currentColor"
      d="M4 8a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z"
      class={clsx(item.inner, itemNames.inner)}
    />
  </svg>
);

/** Cards in rows of three. Twos take the rest, so that no card is left alone in a row. */
function cardRows(count: number): number[] {
  if (count === 1) return [1];
  const twos = [0, 2, 1][count % 3];
  const rows = Array<number>((count - twos * 2) / 3).fill(3);
  rows.splice(twos === 1 ? Math.ceil(rows.length / 2) : rows.length, 0, ...Array(twos).fill(2));
  return rows;
}

/**
 * One group in three looks: a list, cards for choices that need a description line, or pills for
 * short choices. All three sit in one fieldset, so the label and any error show the same way.
 */
export const RadioGroup = defineComponent({
  name: "RadioGroup",
  props: {
    options: { type: Array as PropType<Choice[]>, required: true },
    /** The chosen option's value, or "" for none. */
    value: { type: String, required: true },
    variant: text<"list" | "cards" | "pills">(),
    label: text(),
    required: optionalBoolean,
    /** Shown under the options. */
    error: text(),
  },
  emits: { change: (_: string) => true },
  setup(props, { emit }) {
    const id = useUniqueId();
    const errorId = `${id}-error`;
    // Every look is one radiogroup, so a screen reader hears the same state from all three.
    const state = () => ({
      "aria-required": props.required || undefined,
      "aria-invalid": props.error ? true : undefined,
      "aria-describedby": props.error ? errorId : undefined,
    });

    const pills = shallowRef<HTMLElement>();
    const pick = async (value: string) => {
      emit("change", value);
      // The browser has moved the mark already; the program may have refused.
      await nextTick();
      pills.value?.querySelectorAll("input").forEach((input, i) => {
        input.checked = props.options[i]?.value === props.value;
      });
    };
    const drawPills = () => (
      <div
        ref={pills}
        role="radiogroup"
        class={clsx(radioGroupStyles.track, names.track)}
        {...state()}
      >
        {props.options.map((o, i) => (
          <label
            key={`${o.value}-${i}`}
            class={clsx(radioGroupStyles.option, names.option)}
            data-selected={o.value === props.value || undefined}
          >
            <input
              type="radio"
              class={clsx(radioGroupStyles.input, names.input)}
              name={id}
              checked={o.value === props.value}
              onInput={() => void pick(o.value)}
            />
            <span class={clsx(radioGroupStyles.text, names.text)}>
              <span>{o.label}</span>
              {o.description ? (
                <span class={clsx(radioGroupStyles.description, names.description)}>
                  {o.description}
                </span>
              ) : null}
            </span>
          </label>
        ))}
      </div>
    );

    const drawCards = () => {
      // An option without a value cannot be told from "nothing chosen".
      const options = props.options.filter((o) => o.value);
      // One Tab stop, as in every radiogroup: the chosen card, or the first.
      const stop = Math.max(
        0,
        options.findIndex((o) => o.value === props.value),
      );
      let from = 0;
      return (
        <div onKeydown={moveRadio}>
          <div class={clsx(cards.root, cardNames.root)} role="radiogroup" {...state()}>
            <div class={clsx(cardNames.grid, cards.grid)}>
              {cardRows(options.length).map((columns, row) => {
                const at = from;
                from += columns;
                return (
                  <div
                    key={`row-${row}`}
                    class={clsx(cardNames.row, cards.row)}
                    data-columns={columns}
                  >
                    {options.slice(at, from).map((o, i) => drawCard(o, at + i, options, stop))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    };
    const drawCard = (o: Choice, i: number, options: Choice[], stop: number) => (
      <div
        key={`${o.value}-${i}`}
        class={clsx(cardNames.item, cards.item)}
        // In a narrow space the cards go two in a row, and an odd last one fills its row.
        data-span={options.length % 2 === 1 && i === options.length - 1 ? "full" : undefined}
      >
        <button
          type="button"
          role="radio"
          aria-checked={o.value === props.value}
          tabindex={i === stop ? 0 : -1}
          class={clsx(cardNames.card, cards.card)}
          onClick={() => emit("change", o.value)}
        >
          <div class={clsx(cardNames.content, cards.content)}>
            <div class={clsx(cardNames.text, cards.text)}>
              <div class={clsx(cardNames.title, cards.title)}>{drawInline(inline(o.label))}</div>
              {o.description ? (
                <div class={clsx(cardNames.subtitle, cards.subtitle)}>
                  {drawInline(inline(o.description))}
                </div>
              ) : null}
            </div>
          </div>
        </button>
      </div>
    );

    const drawList = () => (
      <RadioGroupRoot
        asChild
        // null is "nothing chosen": "" could be an option's value.
        modelValue={props.options.some((o) => o.value === props.value) ? props.value : null}
        onUpdate:modelValue={(next) => {
          // Choosing what is chosen already is no change.
          if (next !== props.value) emit("change", String(next));
        }}
      >
        {() => (
          <div
            class={clsx(group.root, groupNames.root, group.variant.clear, groupNames.variant.clear)}
            {...state()}
          >
            {props.options.map((o, i) => {
              const key = `${id}-${i}`;
              return (
                <label
                  key={`${o.value}-${i}`}
                  for={key}
                  class={clsx(item.container, itemNames.container)}
                >
                  <RadioGroupItem asChild value={o.value}>
                    {() => (
                      <button
                        id={key}
                        class={clsx(item.root, itemNames.root)}
                        // Its labels name it. reka-ui copies them once, and they can still stream in.
                        aria-label={undefined}
                      >
                        {dot()}
                      </button>
                    )}
                  </RadioGroupItem>
                  <div class={clsx(item.content, itemNames.content)}>
                    {o.label ? (
                      <label for={key} class={clsx(item.label, itemNames.label)}>
                        {o.label}
                      </label>
                    ) : null}
                    {o.description ? (
                      <p class={clsx(item.description, itemNames.description)}>{o.description}</p>
                    ) : null}
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </RadioGroupRoot>
    );

    return () => {
      const { variant, label, required, error } = props;
      return (
        <fieldset
          class={clsx(radioGroupStyles.root, names.root, variant === "pills" && names.pills)}
        >
          {label ? (
            <legend
              class={clsx(
                fieldStyles.label,
                fieldNames.label,
                radioGroupStyles.legend,
                names.legend,
              )}
            >
              {label}
              {required ? requiredMark() : null}
            </legend>
          ) : null}
          {variant === "pills" ? drawPills() : variant === "cards" ? drawCards() : drawList()}
          {fieldError(error ?? undefined, errorId)}
        </fieldset>
      );
    };
  },
});
