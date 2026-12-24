import { clsx } from "clsx";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { definitions } from "../../common/lib/definitions";
import { optionList } from "../../common/lib/options";
import { field as drawField } from "../../components/Field/Field";
import { Select as SelectView } from "../../components/Select/Select";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules } from "../controls";

export const Select = bind(definitions.Select, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => p.props.placeholder || "Select",
  );
  const field = useField(name, () => p.props.value);
  const value = () => (field.value == null ? "" : String(field.value));
  const rules = useFieldRules(name, () => p.props.rules, value);
  return () => {
    const { label, placeholder } = p.props;
    const options = optionList(p.props.options);
    // A held value that is not an option is listed too, so the field shows it instead of nothing.
    if (value() !== "" && !options.some((o) => o.value === value())) {
      options.push({ value: value(), label: value() });
    }
    return drawField(
      { label, required: rules.required, error: rules.error },
      <SelectView
        options={options}
        value={value()}
        onChange={(next) => {
          rules.clear();
          field.setValue(next);
        }}
        size="lg"
        placeholder={placeholder ?? "Choose…"}
        class={clsx(fieldStyles.control, fieldNames.control)}
        menuClass={clsx(fieldStyles.menu, fieldNames.menu)}
        aria-label={label ? undefined : (placeholder ?? undefined)}
        ariaRequired={rules.required}
        ariaInvalid={!!rules.error}
      />,
    );
  };
});
