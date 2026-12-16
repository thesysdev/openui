import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = {
  trigger: "openui-intelligent-popover-trigger",
  panel: "openui-intelligent-popover",
} as const;

export const popoverStyles = {
  trigger: css`
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: fit-content;
    max-width: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    text-decoration: underline dotted;
    text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
    text-underline-offset: 3px;
    cursor: pointer;
    &:hover {
      color: ${tokens.muted};
    }
    &:focus-visible {
      outline: 2px solid ${tokens.focus};
      outline-offset: 2px;
    }
  `,
  panel: css`
    box-sizing: border-box;
    font-variation-settings: normal;
    position: fixed;
    z-index: 2000;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: max-content;
    max-width: min(280px, calc(100vw - 24px));
    padding: 12px 14px;
    border: 1px solid ${tokens.border};
    border-radius: ${tokens.radiusLg};
    background: ${tokens.canvas};
    color: ${tokens.ink};
    box-shadow: ${tokens.shadow};
    font: 440 14px/1.5 ${tokens.font};
    overflow-y: auto;
    overscroll-behavior: contain;
    outline: none;
    & > * {
      flex-shrink: 0;
    }
    /* Photos, videos and charts have no width of their own, so the panel gives them its full one. */
    &:has(
      .openui-intelligent-photo,
      .openui-intelligent-you-tube,
      .openui-bar-chart,
      .openui-line-chart,
      .openui-area-chart,
      .openui-scatter-chart
    ) {
      width: 280px;
    }
  `,
  /** An icon alone gets a 24px hit area around it, without taking more room. */
  iconTrigger: css`
    position: relative;
    &::after {
      content: "";
      position: absolute;
      top: 50%;
      left: 50%;
      width: max(100%, 24px);
      height: max(100%, 24px);
      transform: translate(-50%, -50%);
    }
  `,
};
