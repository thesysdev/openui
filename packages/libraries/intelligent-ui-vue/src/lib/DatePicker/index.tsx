import { clsx } from "clsx";
import { shallowRef } from "vue";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { definitions } from "../../common/lib/definitions";
import { DatePicker as DatePickerView } from "../../components/DatePicker/DatePicker";
import { outOfRange, readDate } from "../../components/DatePicker/dates";
import { field as drawField } from "../../components/Field/Field";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules, useFormCheck } from "../controls";

export const DatePicker = bind(definitions.DatePicker, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => "Date",
  );
  const field = useField(name, () => p.props.value);
  const rules = useFieldRules(
    name,
    () => p.props.rules,
    () => field.value,
  );
  const stored = () => (typeof field.value === "string" ? field.value : "");
  const open = shallowRef(false);
  /** Why the last pick was refused. */
  const refused = shallowRef<string>();
  const storedError = () =>
    stored() && !readDate(stored())
      ? `"${stored()}" is not a date`
      : outOfRange(stored(), p.props.min, p.props.max);
  useFormCheck(() => !storedError());

  const pick = (date: string) => {
    // As in React, the calendar shows every day, and the field refuses one outside min..max.
    const same = date === stored();
    refused.value = same ? undefined : outOfRange(date, p.props.min, p.props.max);
    if (same || refused.value) return;
    rules.clear();
    field.setValue(date);
  };
  return () => {
    const { label } = p.props;
    const error = refused.value ?? storedError() ?? rules.error;
    return drawField(
      { label, required: rules.required, error },
      <DatePickerView
        value={stored()}
        label={label}
        onPick={pick}
        open={open.value}
        onToggle={(next) => {
          open.value = next;
        }}
        rootClass={clsx(fieldStyles.control, fieldNames.control, error && fieldNames.invalid)}
      />,
    );
  };
});
