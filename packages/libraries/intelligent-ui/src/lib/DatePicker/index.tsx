"use client";

import { DatePicker as RCDatePicker } from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import clsx from "clsx";
import { useState } from "react";
import { Field } from "../../components/Field";
import { names as fieldNames, fieldStyles } from "../../components/Field/field.styles";
import { useField, useFieldName, useFieldRules, useFormCheck } from "../controls";
import { DatePickerSchema } from "./schema";

export * from "./schema";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * "YYYY-MM-DD" <-> Date in local time, because react-components' calendar
 * picks local midnight. Converting through UTC shifted the day: east of UTC a
 * pick saved the day before, west of UTC a stored date showed the day before.
 */
const toDate = (text: unknown): Date | undefined => {
  if (typeof text !== "string" || !DATE.test(text)) return undefined;
  const [y, m, d] = text.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setFullYear(y); // new Date reads a year under 100 as 19xx
  return date.getMonth() === m - 1 ? date : undefined; // rejects 2026-02-30
};

const toText = (date?: Date): string =>
  date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` : "";

const spoken = (text: string) =>
  toDate(text)?.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) ??
  text;

/**
 * Why a date falls outside min..max, or undefined. react-components' calendar
 * cannot grey days out, so the kit refuses such a pick and says why.
 * "YYYY-MM-DD" strings compare in date order.
 */
const outOfRange = (text: string, min?: string, max?: string) => {
  if (!text) return undefined;
  if (min && DATE.test(min) && text < min) return `Choose ${spoken(min)} or later`;
  if (max && DATE.test(max) && text > max) return `Choose ${spoken(max)} or earlier`;
  return undefined;
};

export const DatePicker = defineComponent({
  name: "DatePicker",
  props: DatePickerSchema,
  description: 'Dates, min and max are "YYYY-MM-DD". rules takes only required.',
  component: function DatePickerView({ props, statementId }) {
    const name = useFieldName(props.label, statementId, "Date");
    const field = useField(name, props.value);
    const rules = useFieldRules(name, props.rules, field.value);
    // react-components' DatePicker is a popover and owns no open state itself.
    const [isOpen, setIsOpen] = useState(false);
    const [rangeError, setRangeError] = useState<string>();
    // react-components keeps its own selection while it has none from us: remount to drop a refused pick.
    const [resets, setResets] = useState(0);
    const stored = typeof field.value === "string" ? field.value : "";
    const storedError =
      stored && !toDate(stored)
        ? `"${stored}" is not a date`
        : outOfRange(stored, props.min, props.max);
    useFormCheck(() => !storedError);
    return (
      <Field
        label={props.label}
        required={rules.required}
        error={rangeError ?? storedError ?? rules.error}
      >
        <RCDatePicker
          key={resets}
          className={clsx(
            fieldStyles.control,
            fieldNames.control,
            (rangeError ?? storedError ?? rules.error) && fieldNames.invalid,
          )}
          mode="single"
          selectedSingleDate={toDate(field.value)}
          setSelectedSingleDate={(date?: Date) => {
            // A second click on the chosen day deselects it; keep the date, which is in range.
            if (!date) return setRangeError(undefined);
            const text = toText(date);
            const problem = outOfRange(text, props.min, props.max);
            setRangeError(problem);
            if (problem) {
              if (!toDate(stored)) setResets((n) => n + 1);
              return;
            }
            rules.clear();
            field.setValue(text);
          }}
          isOpen={isOpen}
          setIsOpen={setIsOpen}
        />
      </Field>
    );
  },
});
