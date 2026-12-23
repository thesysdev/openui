import { clsx } from "clsx";
import { names as fieldNames, fieldStyles } from "../../common/components/Field/field.styles";
import { definitions } from "../../common/lib/definitions";
import { baseTextArea } from "../../common/react-components";
import { field as drawField } from "../../components/Field/Field";
import { onEdit, onLeave } from "../../vue/input";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules } from "../controls";

const { textAreaStyles: base, names: baseNames } = baseTextArea;

export const TextArea = bind(definitions.TextArea, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => p.props.placeholder || "Text",
  );
  const field = useField(name, () => p.props.value);
  const rules = useFieldRules(
    name,
    () => p.props.rules,
    () => field.value,
  );
  const shown = () => String(field.value ?? "");
  const edit = onEdit((text) => {
    rules.clear();
    field.setValue(text);
  }, shown);
  const leave = onLeave(rules.check);
  return () => {
    const { label, placeholder, rows } = p.props;
    return drawField(
      { label, required: rules.required, error: rules.error },
      <textarea
        class={clsx(base.root, baseNames.root, fieldStyles.control, fieldNames.control)}
        rows={Math.min(20, Math.max(2, Math.round(rows ?? 3)))}
        value={shown()}
        placeholder={placeholder}
        aria-label={label ? undefined : placeholder}
        aria-required={rules.required || undefined}
        aria-invalid={rules.error ? true : undefined}
        onInput={edit}
        onBlur={leave}
      />,
    );
  };
});
