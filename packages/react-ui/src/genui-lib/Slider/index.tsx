"use client";

import {
  defineComponent,
  parseStructuredRules,
  useFormValidation,
  useIsStreaming,
  useStateField,
  validate,
  type ParsedRule,
} from "@openuidev/react-lang";
import React from "react";
import { SliderBlock as OpenUISliderBlock } from "../../components/Slider";
import { SliderSchema } from "./schema";

export { SliderSchema } from "./schema";

// Rules are written for one value, so check each number of the value and report the first that fails.
const valueToValidate = (vals: number[] | undefined, rules: ParsedRule[]) =>
  vals?.find((v) => validate(v, rules) !== undefined) ?? vals?.[0];

export const Slider = defineComponent({
  name: "Slider",
  props: SliderSchema,
  description: "Numeric slider input; supports continuous and discrete (stepped) variants",
  component: ({ props }) => {
    const isStreaming = useIsStreaming();
    const formValidation = useFormValidation();

    // An empty default is no default: the slider shows its minimum and nothing is sent
    const defaultValue = props.defaultValue?.length ? props.defaultValue : undefined;
    const field = useStateField(props.name, props.value, defaultValue);
    const rules = React.useMemo(() => parseStructuredRules(props.rules), [props.rules]);
    const hasRules = rules.length > 0;
    const value = field.value ?? defaultValue;

    React.useEffect(() => {
      if (!isStreaming && hasRules && formValidation) {
        formValidation.registerField(field.name, rules, () =>
          valueToValidate(field.value as number[] | undefined, rules),
        );
        return () => formValidation.unregisterField(field.name);
      }
      return undefined;
    }, [field.name, field.value, formValidation, hasRules, isStreaming, rules]);

    return (
      <OpenUISliderBlock
        label={(props.label as string) || field.name}
        name={field.name}
        variant={(props.variant as "continuous" | "discrete") || "continuous"}
        min={props.min as number}
        max={props.max as number}
        step={props.step as number | undefined}
        defaultValue={value != null ? (value as number[]) : undefined}
        onValueCommit={(vals: number[]) => {
          field.setValue(vals);
          if (hasRules) {
            formValidation?.validateField(field.name, valueToValidate(vals, rules), rules);
          }
        }}
        disabled={isStreaming}
        isStreaming={isStreaming}
      />
    );
  },
});
