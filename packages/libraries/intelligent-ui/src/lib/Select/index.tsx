"use client";

import {
  Select as RCSelect,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import clsx from "clsx";
import { Field } from "../../components/Field";
import { names as fieldNames, fieldStyles } from "../../components/Field/field.styles";
import { optionList, useField, useFieldName, useFieldRules } from "../controls";
import { SelectSchema } from "./schema";

export * from "./schema";

export const Select = defineComponent({
  name: "Select",
  props: SelectSchema,
  description: "Dropdown, for long option lists.",
  component: ({ props, statementId }) => {
    const name = useFieldName(props.label, statementId, props.placeholder || "Select", props);
    const field = useField(name, props.value);
    const value = field.value == null ? "" : String(field.value);
    const rules = useFieldRules(name, props.rules, value);
    const options = optionList(props.options);
    // A held value that is not an option is listed too, so the field shows it instead of nothing.
    const stray = value !== "" && !options.some((o) => o.value === value);
    return (
      <Field label={props.label} required={rules.required} error={rules.error}>
        {/* Always a string, so Radix keeps it controlled: "" shows the placeholder. */}
        <RCSelect
          value={value}
          onValueChange={(next: string) => {
            // Radix emits "" only from the hidden native <select> it adds inside
            // a <form>, never from a choice, so "" must not wipe the value.
            if (!next) return;
            rules.clear();
            field.setValue(next);
          }}
        >
          {/* Select sizes are "sm" | "md" | "lg", not Input's "small" | "medium" | "large". */}
          <SelectTrigger
            size="lg"
            className={clsx(fieldStyles.control, fieldNames.control)}
            aria-label={props.label ? undefined : props.placeholder}
            aria-required={rules.required || undefined}
            aria-invalid={rules.error ? true : undefined}
          >
            <SelectValue placeholder={props.placeholder ?? "Choose…"} />
          </SelectTrigger>
          <SelectContent className={clsx(fieldStyles.menu, fieldNames.menu)}>
            {options.map((o, i) => (
              <SelectItem key={`${o.value}-${i}`} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
            {stray && <SelectItem value={value}>{value}</SelectItem>}
          </SelectContent>
        </RCSelect>
      </Field>
    );
  },
});
