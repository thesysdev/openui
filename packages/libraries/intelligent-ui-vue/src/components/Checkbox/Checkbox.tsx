import { clsx } from "clsx";
import { CheckboxRoot } from "reka-ui";
import { defineComponent } from "vue";
import { checkboxStyles, names } from "../../common/components/Checkbox/checkbox.styles";
import { baseCheckBoxItem } from "../../common/react-components";
import { useUniqueId } from "../../vue/id";
import { optionalBoolean, text } from "../../vue/props";
import { fieldError, requiredMark } from "../Field/Field";

const { checkBoxItemStyles: base, names: baseNames } = baseCheckBoxItem;

const tick = () => (
  <svg
    class={baseNames.icon}
    width="10"
    height="8"
    viewBox="0 0 10 8"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      class={baseNames.check}
      d="M9 1L3.5 6.5L1 4"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
);

/** A checkbox with its label, a strike-through when it is done, and a field's error. */
export const Checkbox = defineComponent({
  name: "Checkbox",
  props: {
    label: { type: String, required: true },
    checked: optionalBoolean,
    /** Strikes the label through when checked, for to-do lists. */
    lineThrough: optionalBoolean,
    required: optionalBoolean,
    /** Shown under the checkbox. */
    error: text(),
  },
  emits: { change: (_: boolean) => true },
  setup(props, { emit }) {
    const id = useUniqueId();
    return () => {
      const { label, lineThrough, required, error } = props;
      const checked = !!props.checked;
      return (
        <span
          class={clsx(checkboxStyles.root, names.root)}
          data-done={(lineThrough && checked) || undefined}
        >
          <label for={id} class={clsx(base.container, baseNames.container)}>
            <CheckboxRoot
              asChild
              modelValue={checked}
              onUpdate:modelValue={(next) => emit("change", next === true)}
            >
              {() => (
                <button
                  id={id}
                  class={clsx(base.root, baseNames.root)}
                  value="on"
                  aria-required={required || undefined}
                  aria-invalid={error ? true : undefined}
                  // The label names it. reka-ui copies that once, and it can still be streaming in.
                  aria-label={undefined}
                >
                  {checked ? (
                    <span
                      class={clsx(base.indicator, baseNames.indicator)}
                      data-state="checked"
                      style={{ "pointer-events": "none" }}
                    >
                      {tick()}
                    </span>
                  ) : null}
                </button>
              )}
            </CheckboxRoot>
            <div class={clsx(base.content, baseNames.content)}>
              {label || required ? (
                <label for={id} class={clsx(base.label, baseNames.label)}>
                  {label}
                  {required ? requiredMark() : null}
                </label>
              ) : null}
            </div>
          </label>
          {fieldError(error ?? undefined)}
        </span>
      );
    };
  },
});
