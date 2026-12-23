import { clsx } from "clsx";
import { CircleAlert } from "lucide";
import type { VNodeChild } from "vue";
import { fieldStyles, names } from "../../common/components/Field/field.styles";
import { drawIcon, icon } from "../Icon/LucideIcon";

const ALERT = icon("circle-alert", CircleAlert);

/** A required field's marker after its label. */
export const requiredMark = () => (
  <span class={clsx(fieldStyles.required, names.required)} aria-hidden="true">
    *
  </span>
);

/** A field's validation error, under the field. */
export const fieldError = (error?: string, id?: string) =>
  error ? (
    <span id={id} class={clsx(fieldStyles.error, names.error)} role="alert">
      {drawIcon(ALERT, 14, clsx(fieldStyles.errorIcon, names.errorIcon))}
      {error}
    </span>
  ) : null;

export interface FieldProps {
  label?: string | null;
  /** Marks the label with an asterisk. */
  required?: boolean;
  /** Shown under the control. */
  error?: string;
}

/** Wraps a control in its label and error, or draws it bare when it has neither. */
export const field = ({ label, required, error }: FieldProps, control: VNodeChild) =>
  !label && !error ? (
    control
  ) : (
    <label class={clsx(fieldStyles.root, names.root)}>
      {label ? (
        <span class={clsx(fieldStyles.label, names.label)}>
          {label}
          {required ? requiredMark() : null}
        </span>
      ) : null}
      {control}
      {fieldError(error)}
    </label>
  );
