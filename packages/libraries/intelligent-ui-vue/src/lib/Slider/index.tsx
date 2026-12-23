import { definitions } from "../../common/lib/definitions";
import { Slider as SliderView } from "../../components/Slider/Slider";
import { bind } from "../bind";
import { useField, useFieldName } from "../controls";

export const Slider = bind(definitions.Slider, (p) => {
  const field = useField(
    useFieldName(
      () => p.props.label,
      () => p.statementId,
      () => "Slider",
    ),
    () => p.props.value ?? p.props.min,
  );
  return () => (
    <SliderView
      value={typeof field.value === "number" ? field.value : Number(field.value)}
      onChange={(value) => field.setValue(value)}
      min={p.props.min}
      max={p.props.max}
      step={p.props.step}
      label={p.props.label}
      unit={p.props.unit}
      marks={p.props.marks}
    />
  );
});
