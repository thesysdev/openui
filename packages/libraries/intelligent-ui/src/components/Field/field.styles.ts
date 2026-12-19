import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = {
  root: "openui-intelligent-field",
  label: "openui-intelligent-field-label",
  required: "openui-intelligent-field-required",
  error: "openui-intelligent-field-error",
  errorIcon: "openui-intelligent-field-error-icon",
  control: "openui-intelligent-field-control",
  menu: "openui-intelligent-field-menu",
  invalid: "openui-intelligent-field-control--invalid",
} as const;

const subtle = "var(--openui-highlight-subtle, oklch(0.097 0 0 / 0.02))";
const highlight = "var(--openui-highlight, oklch(0.097 0 0 / 0.04))";
const interactive = "var(--openui-border-interactive, oklch(0.097 0 0 / 0.12))";
const danger = "var(--openui-border-danger-emphasis, oklch(0.577 0.215 27.325 / 1))";
const dangerRing = "0 0 0 2.5px var(--openui-border-danger, oklch(0.577 0.215 27.325 / 0.08))";
const pad = "calc(var(--openui-space-s, 8px) - 1px) var(--openui-space-m, 12px)";

export const fieldStyles = {
  /*
   * One look for every field, taken from react-components' large Input. Select, TextArea and
   * DatePicker each draw their own, so beside an Input they came out taller, rounder or darker.
   * Hover, focus, open and error states keep react-components' own borders.
   */
  control: css`
    box-sizing: border-box;
    /* A long chosen value (a URL, say) ends in an ellipsis instead of widening the field. */
    &.openui-select-trigger {
      min-width: 0;
      max-width: 100%;
    }
    &.openui-select-trigger:focus-visible {
      outline: 2px solid ${tokens.focus};
      outline-offset: 2px;
    }
    & .openui-date-picker-trigger:focus-visible {
      outline: 2px solid ${tokens.focus};
      outline-offset: 2px;
    }
    /* A focused text field's border reaches 3:1 against the page; an error keeps its red. */
    &.openui-input:focus-within:not([aria-invalid="true"]),
    &.openui-text-area:focus-within:not([aria-invalid="true"]) {
      border-color: ${tokens.muted};
    }
    &.openui-select-trigger .openui-select-trigger-icon {
      flex: none;
    }
    &.openui-select-trigger .openui-select-value,
    &.openui-select-trigger .openui-select-value * {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    &.openui-select-trigger,
    & .openui-date-picker-trigger {
      box-sizing: border-box;
      padding: ${pad};
      border-radius: var(--openui-radius-l, 10px);
    }
    &.openui-select-trigger:not(:hover):not([data-state="open"]):not([aria-invalid="true"]),
    & .openui-date-picker-trigger:not(:hover):not([data-state="open"]) {
      border-color: ${interactive};
    }
    & .openui-date-picker-trigger {
      gap: var(--openui-space-s, 8px);
      background-color: ${subtle};
      box-shadow: none;
    }
    /* An error outlines Select and DatePicker the way it outlines an Input. */
    &.openui-select-trigger[aria-invalid="true"],
    &.openui-intelligent-field-control--invalid
      .openui-date-picker-trigger:not([data-state="open"]) {
      border-color: ${danger};
      box-shadow: ${dangerRing};
    }
    & .openui-date-picker-trigger:hover,
    & .openui-date-picker-trigger[data-state="open"] {
      background-color: ${highlight};
    }
    &.openui-text-area {
      padding: ${pad};
      border-radius: var(--openui-radius-l, 10px);
    }
  `,
  /** A Select's open menu: a long option wraps inside the screen, so every word can be read. */
  menu: css`
    max-width: calc(100vw - 24px);
    /* The same canvas as a Popover's panel, so the two popups match. */
    &.openui-select-content {
      background-color: ${tokens.canvas};
    }
    & .openui-select-item {
      height: auto;
      min-height: 32px;
      padding-block: 4px;
    }
    & .openui-select-item-text,
    & .openui-select-item-text * {
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
  `,
  root: css`
    font-variation-settings: normal;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  `,
  label: css`
    overflow-wrap: anywhere;
    color: ${tokens.ink};
    font-size: 14px;
    line-height: 1.4;
    font-weight: 560;
  `,
  required: css`
    margin-left: 2px;
  `,
  error: css`
    display: flex;
    align-items: center;
    gap: 6px;
    color: ${tokens.danger};
    font-size: 13px;
    line-height: 18px;
  `,
  errorIcon: css`
    flex: none;
  `,
};
