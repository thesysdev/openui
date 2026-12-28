import { clsx } from "clsx";
import { shallowRef, watch } from "vue";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { definitions } from "../../common/lib/definitions";
import { baseInput } from "../../common/react-components";
import { field as drawField } from "../../components/Field/Field";
import { onEdit, onLeave } from "../../vue/input";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules, useFormCheck } from "../controls";

const { inputStyles: base, names: baseNames } = baseInput;

const GROUPED = /^[+-]?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3})(\.\d*)?$/;

/** A typed number: plain decimals and exponents, with thousands commas; not "2,50", "0x40" or "Infinity". */
const readNumber = (text: string) => {
  if (text.includes(",") && !GROUPED.test(text.trim())) return NaN;
  const plain = text.replace(/,/g, "").trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(plain) ? Number(plain) : NaN;
};

export const Input = bind(definitions.Input, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => p.props.placeholder || "Input",
  );
  const field = useField(name, () => p.props.value ?? "");
  const numeric = () => p.props.type === "number";
  // A number field shows what is typed ("1." or "-") until it parses.
  const draft = shallowRef<string | null>(null);
  // Length and pattern rules check text: the number as typed ("02134"), else its digits.
  let typed = "";
  const checked = () => {
    const { value } = field;
    if (!numeric() || typeof value !== "number") return value;
    return readNumber(typed) === value ? typed : String(value);
  };
  const rules = useFieldRules(name, () => p.props.rules, checked);
  // Text that is not a number holds back a send and says so, rather than send the last number.
  const unreadable = () =>
    numeric() && !!draft.value?.trim() && !Number.isFinite(readNumber(draft.value));
  const showUnreadable = shallowRef(false);
  useFormCheck(() => {
    if (!unreadable()) return true;
    showUnreadable.value = true;
    return false;
  });
  // A value set from outside (a reset, a formula) replaces a draft that no longer matches it.
  watch(
    () => field.value as unknown,
    (stored) => {
      const text = draft.value;
      if (text === null) return;
      const matches = text.trim() === "" ? stored == null : Object.is(readNumber(text), stored);
      if (!matches) draft.value = null;
    },
  );

  const shown = () => draft.value ?? String(field.value ?? "");
  const edit = onEdit((text) => {
    rules.clear();
    showUnreadable.value = false;
    if (!numeric()) return field.setValue(text);
    draft.value = text;
    typed = text.replace(/,/g, "").trim();
    const parsed = readNumber(text);
    // An emptied number field holds null -- neither 0 nor "" -- so a program can tell "empty" from
    // zero. The schema types the value string | number, and widening it would change the prompt,
    // hence the cast.
    if (text.trim() === "") field.setValue(null as unknown as number);
    else if (Number.isFinite(parsed)) field.setValue(parsed);
  }, shown);
  const leave = onLeave(() => {
    if (unreadable()) {
      showUnreadable.value = true;
      return;
    }
    draft.value = null;
    rules.check();
  });

  return () => {
    const { label, placeholder } = p.props;
    const error =
      rules.error ?? (unreadable() && showUnreadable.value ? "Enter a number" : undefined);
    return drawField(
      { label, required: rules.required, error },
      <input
        // "large" is the field size every control matches (40px); OpenUI's default is 36px.
        class={clsx(
          base.root,
          base.size.large,
          baseNames.root,
          baseNames.size.large,
          fieldStyles.control,
          fieldNames.control,
        )}
        autocomplete="off"
        type="text"
        inputmode={numeric() ? "decimal" : undefined}
        value={shown()}
        placeholder={placeholder}
        aria-label={label ? undefined : placeholder}
        aria-required={rules.required || undefined}
        aria-invalid={error ? true : undefined}
        onInput={edit}
        onBlur={leave}
      />,
    );
  };
});
