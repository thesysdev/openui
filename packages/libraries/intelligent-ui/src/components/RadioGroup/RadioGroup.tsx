"use client";

import { OptionCards, RadioGroup as RCRadioGroup, RadioItem } from "@openuidev/react-components";
import clsx from "clsx";
import { useEffect, useId, useRef } from "react";
import { moveRadio } from "../../shared/radioKeys";
import { FieldError, RequiredMark } from "../Field";
import { names as fieldNames, fieldStyles } from "../Field/field.styles";
import { names, radioGroupStyles } from "./radioGroup.styles";

export interface RadioOption {
  value: string;
  label: string;
  description?: string;
}

export interface RadioGroupProps {
  options: RadioOption[];
  /** The chosen option's value, or "" for none. */
  value: string;
  onChange: (value: string) => void;
  /** list (the default), cards for choices that need a description line, or pills for short choices. */
  variant?: "list" | "cards" | "pills";
  label?: string;
  required?: boolean;
  /** Shown under the options. */
  error?: string;
}

/**
 * One group, three renderings:
 *
 *   list   -> react-components' RadioGroup + RadioItem
 *   cards  -> react-components' OptionCards (its title/subtitle match label/description)
 *   pills  -> the kit's own markup, kept deliberately
 *
 * All three sit in one fieldset, so the label and any error show the same way.
 */
export function RadioGroup({
  options,
  value,
  onChange,
  variant: variantProp,
  label,
  required,
  error,
}: RadioGroupProps) {
  const name = useId();
  const variant = variantProp ?? "list";
  const errorId = `${name}-error`;
  // Every rendering is one radiogroup, so a screen reader hears the same state from all three.
  const state = {
    "aria-required": required || undefined,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errorId : undefined,
  };
  // react-components' cards are each a Tab stop: only the chosen one (or the first) stays one.
  const cards = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const radios = [...(cards.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    const chosen = radios.find((r) => r.getAttribute("aria-checked") === "true") ?? radios[0];
    for (const r of radios) r.tabIndex = r === chosen ? 0 : -1;
  });
  let body;
  if (variant === "pills") {
    // The kit's pills, unchanged.
    body = (
      <div role="radiogroup" className={clsx(radioGroupStyles.track, names.track)} {...state}>
        {options.map((o, i) => (
          <label
            key={`${o.value}-${i}`}
            className={clsx(radioGroupStyles.option, names.option)}
            data-selected={o.value === value || undefined}
          >
            <input
              type="radio"
              className={clsx(radioGroupStyles.input, names.input)}
              name={name}
              checked={o.value === value}
              onChange={() => onChange(o.value)}
            />
            <span className={clsx(radioGroupStyles.text, names.text)}>
              <span>{o.label}</span>
              {o.description ? (
                <span className={clsx(radioGroupStyles.description, names.description)}>
                  {o.description}
                </span>
              ) : null}
            </span>
          </label>
        ))}
      </div>
    );
  } else if (variant === "cards") {
    body = (
      <div ref={cards} onKeyDown={moveRadio}>
        <OptionCards
          items={options.map((o) => ({ value: o.value, title: o.label, subtitle: o.description }))}
          selected={value ? [value] : []}
          type="single"
          onToggle={onChange}
          {...state}
        />
      </div>
    );
  } else {
    body = (
      <RCRadioGroup value={value} onValueChange={onChange} {...state}>
        {options.map((o, i) => (
          <RadioItem
            key={`${o.value}-${i}`}
            value={o.value}
            label={o.label}
            description={o.description}
          />
        ))}
      </RCRadioGroup>
    );
  }
  return (
    <fieldset
      className={clsx(radioGroupStyles.root, names.root, variant === "pills" && names.pills)}
    >
      {label ? (
        <legend
          className={clsx(
            fieldStyles.label,
            fieldNames.label,
            radioGroupStyles.legend,
            names.legend,
          )}
        >
          {label}
          {required ? <RequiredMark /> : null}
        </legend>
      ) : null}
      {body}
      <FieldError error={error} id={errorId} />
    </fieldset>
  );
}
