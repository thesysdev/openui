import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

const FILL = `var(--_openui-intelligent-segment-fill, ${tokens.canvas})`;

export const names = {
  root: "openui-intelligent-segmented-control",
  block: "openui-intelligent-segmented-control--block",
  option: "openui-intelligent-segmented-control-option",
  moreStart: "openui-intelligent-segmented-control--more-start",
  moreEnd: "openui-intelligent-segmented-control--more-end",
  moreBoth: "openui-intelligent-segmented-control--more-both",
} as const;

const FADE = "transparent, #000 28px";

/**
 * Each option is the kit's Button (ghost, small) reshaped into a segment: muted text and no hover
 * fill until chosen, then a raised pill. Colours go through its tokens; what Button and
 * react-components set themselves is overridden with all three classes.
 */
export const segmentedControlStyles = {
  root: css`
    box-sizing: border-box;
    font-variation-settings: normal;
    display: inline-flex;
    align-self: flex-start;
    gap: 2px;
    max-width: 100%;
    padding: 3px;
    overflow-x: auto;
    border-radius: 999px;
    background: ${tokens.surface};
    scrollbar-width: none;
    .openui-intelligent-col--center > &,
    .openui-intelligent-flashcard-face > & {
      align-self: center;
    }
    .openui-intelligent-col--end > & {
      align-self: flex-end;
    }
  `,
  moreStart: css`
    mask-image: linear-gradient(to right, ${FADE});
  `,
  moreEnd: css`
    mask-image: linear-gradient(to left, ${FADE});
  `,
  moreBoth: css`
    mask-image: linear-gradient(to right, ${FADE}, #000 calc(100% - 28px), transparent);
  `,
  block: css`
    display: flex;
    width: 100%;
    align-self: stretch;
  `,
  /* The label's colour is set directly: the ink token reads react-components' text token, so setting
     that token to muted here would leave no ink for hover and the chosen option to return to. */
  option: css`
    nullbox-sizing: border-box;
    &.openui-button {
      color: ${tokens.muted};
      --openui-highlight: transparent;
    }
    &.openui-button:hover {
      color: ${tokens.ink};
    }
    &.openui-button[aria-checked="true"] {
      color: ${tokens.ink};
      --openui-highlight: ${FILL};
    }
    &.openui-button.openui-intelligent-button {
      flex: 1 0 auto;
      align-self: stretch;
      min-height: 0;
      padding: 6px 14px;
      border-width: 0;
      font-size: 13px;
      line-height: 1.4;
      font-weight: 400;
      transition:
        background-color 0.2s,
        color 0.2s;
      @media (max-width: 640px) {
        padding: 6px 11px;
      }
    }
    /* The track clips anything outside it, so the ring is drawn inside the option. */
    &.openui-button.openui-intelligent-button:focus-visible {
      outline-offset: -2px;
    }
    &.openui-button.openui-intelligent-button[aria-checked="true"] {
      background-color: ${FILL};
      font-weight: 560;
      box-shadow:
        ${tokens.shadowSm},
        0 0 0 1px ${tokens.border};
    }
  `,
};
