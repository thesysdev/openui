import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = { root: "openui-intelligent-checkbox" } as const;

/** The box and label are react-components', so they go by their stable classes. */
export const checkboxStyles = {
  root: css`
    font-variation-settings: normal;
    display: inline-flex;
    flex-direction: column;
    gap: 6px;
    & .openui-check-box-item-container {
      align-items: center;
      gap: 9px;
      min-height: 28px;
      padding: 0;
      /* react-components clips here, which cut the focus ring. */
      overflow: visible;
    }
    & .openui-check-box-item {
      width: 17px;
      height: 17px;
      margin: 0;
      border-color: ${tokens.muted};
      border-radius: 3px;
    }
    & .openui-check-box-item:focus-visible {
      outline: 2px solid ${tokens.focus};
      outline-offset: 2px;
    }
    & .openui-check-box-item[aria-invalid="true"] {
      border-color: var(--openui-border-danger-emphasis, oklch(0.577 0.215 27.325 / 1));
    }
    & .openui-check-box-item[data-state="checked"] {
      border-color: ${tokens.ink};
      background-color: ${tokens.ink};
    }
    & .openui-check-box-item-indicator {
      color: ${tokens.onInk};
    }
    & .openui-check-box-item-label {
      font: inherit;
      letter-spacing: inherit;
      color: ${tokens.ink};
    }
    &[data-done] .openui-check-box-item-label {
      color: ${tokens.muted};
      text-decoration: line-through;
    }
  `,
};
