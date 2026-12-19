"use client";
import { defineComponent, useIsStreaming, type ComponentRenderProps } from "@openuidev/react-lang";
import {
  MultiSelectFilter,
  type MultiSelectFilterProps,
} from "../../../components/filters/MultiSelectFilter";
import { options } from "../../../components/filters/options";
import type { Covered, SchemaCoverage } from "../../schemaCoverage";
import { useFilterField } from "../useFilterField";
import { multiSelectFilterPropsSchema, type MultiSelectFilterSchemaProps } from "./schema";
export const MultiSelectFilterComponent = defineComponent({
  name: "MultiSelectFilter",
  props: multiSelectFilterPropsSchema,
  description:
    'Dropdown with checkboxes. value takes the $variable that holds an array of the selected options\' values ($plans = [], and [] means all). For live data, pass that $variable whole to a tool argument that takes a list, so every ticked option counts: never only its first value ($plans[0]), and never in a query string or @Filter(..., "==", $plans), which match one choice at most. With no list argument, or data written into the program, use SelectFilter or ChipFilter.',
  component: MultiSelectFilterView,
});
function MultiSelectFilterView({ props }: ComponentRenderProps<MultiSelectFilterSchemaProps>) {
  const streaming = useIsStreaming();
  const list = options(props.options);
  const field = useFilterField(props.value, "multiSelect", props.label, list);
  return (
    <MultiSelectFilter
      {...props}
      name={field.name}
      value={field.value}
      onChange={field.setValue}
      streaming={streaming}
      options={list}
    />
  );
}

// Every schema field reaches MultiSelectFilter.
export type MultiSelectFilterSchemaCovered = Covered<
  SchemaCoverage<MultiSelectFilterSchemaProps, MultiSelectFilterProps>
>;
