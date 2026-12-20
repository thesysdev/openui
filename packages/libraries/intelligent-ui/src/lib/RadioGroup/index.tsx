"use client";

import { defineComponent } from "@openuidev/react-lang";
import { RadioGroup as RadioGroupView } from "../../components/RadioGroup";
import { choiceList, useField, useFieldName, useFieldRules } from "../controls";
import { RadioGroupSchema } from "./schema";

export * from "./schema";

export const RadioGroup = defineComponent({
  name: "RadioGroup",
  props: RadioGroupSchema,
  description: "pills for short choices; cards for choices that need a description line.",
  component: function RadioGroupBinding({ props, statementId }) {
    const fieldName = useFieldName(props.label, statementId, "Choice");
    const field = useField(fieldName, props.value ?? "");
    const value = field.value == null ? "" : String(field.value);
    const options = choiceList(props.options);
    // A value whose option is gone shows nothing checked, so the rules read it as empty.
    const shown = options.some((o) => o.value === value) ? value : "";
    const rules = useFieldRules(fieldName, props.rules, shown);
    return (
      <RadioGroupView
        options={options}
        value={value}
        onChange={(next) => {
          rules.clear();
          field.setValue(next);
        }}
        variant={props.variant}
        label={props.label}
        required={rules.required}
        error={rules.error}
      />
    );
  },
});
