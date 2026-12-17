"use client";

import { defineComponent } from "@openuidev/react-lang";
import { SegmentedControl as SegmentedControlView } from "../../components/SegmentedControl";
import { optionList, useField, useFieldName, useRunAction } from "../controls";
import { SegmentedControlSchema } from "./schema";

export * from "./schema";

export const SegmentedControl = defineComponent({
  name: "SegmentedControl",
  props: SegmentedControlSchema,
  description:
    "2 to 4 short choices. onChange runs after selection. label names the group for screen readers.",
  component: function SegmentedControlBinding({ props, statementId }) {
    const run = useRunAction();
    const field = useField(useFieldName(undefined, statementId, "Choice"), props.value);
    return (
      <SegmentedControlView
        options={optionList(props.options)}
        value={field.value == null ? "" : String(field.value)}
        label={props.label}
        onChange={(value) => {
          if (field.value === value) return;
          field.setValue(value);
          run(value, props.onChange, false);
        }}
        block={props.block}
      />
    );
  },
});
