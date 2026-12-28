import { definitions } from "../../common/lib/definitions";
import { optionList } from "../../common/lib/options";
import { SegmentedControl as SegmentedControlView } from "../../components/SegmentedControl/SegmentedControl";
import { bind } from "../bind";
import { useField, useFieldName, useRunAction } from "../controls";

export const SegmentedControl = bind(definitions.SegmentedControl, (p) => {
  const run = useRunAction();
  const name = useFieldName(
    () => undefined,
    () => p.statementId,
    () => "Choice",
  );
  const field = useField(name, () => p.props.value);
  return () => (
    <SegmentedControlView
      options={optionList(p.props.options)}
      value={field.value == null ? "" : String(field.value)}
      label={p.props.label}
      onChange={(value) => {
        if (field.value === value) return;
        field.setValue(value);
        void run(value, p.props.onChange, false);
      }}
      block={p.props.block}
    />
  );
});
