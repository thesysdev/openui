"use client";

import { defineComponent } from "@openuidev/react-lang";
import { Slider as SliderView } from "../../components/Slider";
import { useField, useFieldName } from "../controls";
import { SliderSchema } from "./schema";

export * from "./schema";

export const Slider = defineComponent({
  name: "Slider",
  props: SliderSchema,
  description: 'Shows label and value; unit like "%" or "$" formats the value.',
  component: function SliderBinding({ props, statementId }) {
    const field = useField(
      useFieldName(props.label, statementId, "Slider"),
      props.value ?? props.min,
    );
    return (
      <SliderView
        value={typeof field.value === "number" ? field.value : Number(field.value)}
        onChange={(value) => field.setValue(value)}
        min={props.min}
        max={props.max}
        step={props.step}
        label={props.label}
        unit={props.unit}
        marks={props.marks}
      />
    );
  },
});
