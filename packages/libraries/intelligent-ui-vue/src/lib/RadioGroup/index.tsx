import { definitions } from "../../common/lib/definitions";
import { choiceList } from "../../common/lib/options";
import { RadioGroup as RadioGroupView } from "../../components/RadioGroup/RadioGroup";
import { bind } from "../bind";
import { useField, useFieldName, useFieldRules } from "../controls";

export const RadioGroup = bind(definitions.RadioGroup, (p) => {
  const name = useFieldName(
    () => p.props.label,
    () => p.statementId,
    () => "Choice",
  );
  const field = useField(name, () => p.props.value ?? "");
  const value = () => (field.value == null ? "" : String(field.value));
  // A value whose option is gone shows nothing checked, so the rules read it as empty.
  const shown = () => (choiceList(p.props.options).some((o) => o.value === value()) ? value() : "");
  const rules = useFieldRules(name, () => p.props.rules, shown);
  return () => (
    <RadioGroupView
      options={choiceList(p.props.options)}
      value={value()}
      onChange={(next) => {
        rules.clear();
        field.setValue(next);
      }}
      variant={p.props.variant}
      label={p.props.label}
      required={rules.required}
      error={rules.error}
    />
  );
});
