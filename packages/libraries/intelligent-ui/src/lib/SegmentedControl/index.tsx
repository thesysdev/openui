"use client";

import { defineComponent } from "@openuidev/react-lang";
import { SegmentedControl as SegmentedControlView } from "../../components/SegmentedControl";
import { optionList, useField, useFieldName } from "../controls";
import { SegmentedControlSchema } from "./schema";

export * from "./schema";

export const SegmentedControl = defineComponent({
  name: "SegmentedControl",
  props: SegmentedControlSchema,
  description: "2 to 4 short choices in a row.",
  component: function SegmentedControlBinding({ props, statementId }) {
    const field = useField(useFieldName(undefined, statementId, "Choice", props), props.value);
    return (
      <SegmentedControlView
        options={optionList(props.options)}
        value={field.value == null ? "" : String(field.value)}
        onChange={(value) => field.setValue(value)}
        block={props.block}
      />
    );
  },
});
