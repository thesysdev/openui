import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = {
  root: "openui-intelligent-link",
  arrow: "openui-intelligent-link-arrow",
} as const;

export const linkStyles = {
  root: css`
    font-variation-settings: normal;
    width: fit-content;
    max-width: 100%;
    color: inherit;
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
    text-underline-offset: 3px;
    overflow-wrap: anywhere;
    &:hover {
      text-decoration-color: currentColor;
    }
    &:focus-visible {
      outline: 2px solid ${tokens.focus};
      outline-offset: 3px;
    }
  `,
  arrow: css`
    display: inline;
    width: 0.85em;
    height: 0.85em;
    margin-left: 2px;
    vertical-align: -0.05em;
  `,
};
