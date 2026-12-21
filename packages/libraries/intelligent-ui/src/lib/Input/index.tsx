"use client";

import { Input as RCInput } from "@openuidev/react-components";
import { defineComponent } from "@openuidev/react-lang";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { Field } from "../../components/Field";
import { names as fieldNames, fieldStyles } from "../../components/Field/field.styles";
import { useField, useFieldName, useFieldRules, useFormCheck } from "../controls";
import { InputSchema } from "./schema";

export * from "./schema";

const GROUPED = /^[+-]?(\d{1,3}(,\d{3})+|\d{1,2}(,\d{2})+,\d{3})(\.\d*)?$/;

/** A typed number: plain decimals and exponents, with thousands commas; not "2,50", "0x40" or "Infinity". */
const readNumber = (text: string) => {
  if (text.includes(",") && !GROUPED.test(text.trim())) return NaN;
  const plain = text.replace(/,/g, "").trim();
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(plain) ? Number(plain) : NaN;
};

export const Input = defineComponent({
  name: "Input",
  props: InputSchema,
  description: "Text or number field; a number field stores numbers, and null when emptied.",
  component: function InputView({ props, statementId }) {
    const name = useFieldName(props.label, statementId, props.placeholder || "Input");
    const field = useField(name, props.value ?? "");
    const numeric = props.type === "number";
    // A number field shows what is typed ("1." or "-") until it parses.
    const [draft, setDraft] = useState<string | null>(null);
    // Length and pattern rules check text: the number as typed ("02134"), else its digits.
    const [typed, setTyped] = useState("");
    const checked =
      numeric && typeof field.value === "number"
        ? readNumber(typed) === field.value
          ? typed
          : String(field.value)
        : field.value;
    const rules = useFieldRules(name, props.rules, checked);
    // Text that is not a number holds back a send and says so, rather than send the last number.
    const unreadable = numeric && !!draft?.trim() && !Number.isFinite(readNumber(draft));
    const [showUnreadable, setShowUnreadable] = useState(false);
    useFormCheck(() => {
      if (unreadable) setShowUnreadable(true);
      return !unreadable;
    });
    // A value set from outside (a reset, a formula) replaces a draft that no longer matches it.
    const stored = field.value;
    useEffect(() => {
      const matches = (text: string) =>
        text.trim() === "" ? stored == null : Object.is(readNumber(text), stored);
      setDraft((text) => (text === null || matches(text) ? text : null));
    }, [stored]);
    const error = rules.error ?? (unreadable && showUnreadable ? "Enter a number" : undefined);
    return (
      <Field label={props.label} required={rules.required} error={error}>
        <RCInput
          className={clsx(fieldStyles.control, fieldNames.control)}
          // "large" is the field size every control matches (40px); the
          // default "medium" is 36px, which left the controls uneven.
          size="large"
          type="text"
          inputMode={numeric ? "decimal" : undefined}
          value={draft ?? String(field.value ?? "")}
          placeholder={props.placeholder}
          aria-label={props.label ? undefined : props.placeholder}
          aria-required={rules.required || undefined}
          aria-invalid={error ? true : undefined}
          hasError={!!error}
          onChange={(event) => {
            rules.clear();
            setShowUnreadable(false);
            const text = event.target.value;
            if (!numeric) return field.setValue(text);
            setDraft(text);
            setTyped(text.replace(/,/g, "").trim());
            const parsed = readNumber(text);
            // An emptied number field holds null -- neither 0 nor "" -- so a program can
            // tell "empty" from zero. The schema types the value string | number,
            // and widening it would change the prompt, hence the cast.
            if (text.trim() === "") field.setValue(null as unknown as number);
            else if (Number.isFinite(parsed)) field.setValue(parsed);
          }}
          onBlur={() => {
            if (unreadable) return setShowUnreadable(true);
            setDraft(null);
            rules.check();
          }}
        />
      </Field>
    );
  },
});
