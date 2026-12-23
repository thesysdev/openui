import { definitions } from "../../common/lib/definitions";
import { Checkbox as CheckboxView } from "../../components/Checkbox/Checkbox";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules } from "../controls";

export const Checkbox = bind(definitions.Checkbox, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => "Checkbox",
  );
  const field = useField(name, () => p.props.checked ?? false);
  const checked = () => field.value === true;
  // "required" means ticked; vue-lang counts false as a value, so unticked reports empty.
  const rules = useFieldRules(
    name,
    () => p.props.rules,
    () => checked() || "",
  );
  return () => (
    <CheckboxView
      label={String(p.props.label ?? "")}
      checked={checked()}
      onChange={(next) => {
        rules.clear();
        field.setValue(next);
      }}
      lineThrough={p.props.lineThrough}
      required={rules.required}
      error={rules.error}
    />
  );
});
