"use client";
import { defineComponent, useIsStreaming, type ComponentRenderProps } from "@openuidev/react-lang";
import { options } from "../../../components/filters/options";
import { PeriodPicker, type PeriodPickerProps } from "../../../components/filters/PeriodPicker";
import type { Covered, SchemaCoverage } from "../../schemaCoverage";
import { useFilterField } from "../useFilterField";
import { periodPickerPropsSchema, type PeriodPickerSchemaProps } from "./schema";
export const PeriodPickerComponent = defineComponent({
  name: "PeriodPicker",
  props: periodPickerPropsSchema,
  description:
    'Segmented control for a few date presets, e.g. [{value: "7d", label: "7D"}, {value: "30d", label: "30D"}]. value takes the $variable that holds the selected option\'s value ($period = "30d"). With live data, pass its dates from @DateRange($period) into query arguments (it reads "7d", "30d", "90d", "12m" and "ytd"); with written-in data, key the data by the $variable.',
  component: PeriodPickerView,
});
function PeriodPickerView({ props }: ComponentRenderProps<PeriodPickerSchemaProps>) {
  const streaming = useIsStreaming();
  const field = useFilterField(props.value, "period", undefined, props.options);
  return (
    <PeriodPicker
      {...props}
      value={field.value}
      onChange={field.setValue}
      streaming={streaming}
      options={options(props.options)}
    />
  );
}

// Every schema field reaches PeriodPicker.
export type PeriodPickerSchemaCovered = Covered<
  SchemaCoverage<PeriodPickerSchemaProps, PeriodPickerProps>
>;
