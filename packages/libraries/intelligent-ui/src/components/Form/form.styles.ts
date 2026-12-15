import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = { root: "openui-intelligent-form" } as const;

/** The closing action's extra space is not flat, because the children are the model's. */
export const formStyles = {
  root: css`
    font-variation-settings: normal;
    display: flex;
    flex-direction: column;
    gap: ${tokens.fieldGap};
    min-width: 0;
    & > .openui-intelligent-row:last-child:has(> .openui-intelligent-button),
    & > .openui-intelligent-button:last-child {
      margin-top: calc(${tokens.actionGap} - ${tokens.fieldGap});
    }
    /* A Label in a form reads as a field label and sits with the group it names. */
    && .openui-intelligent-label {
      color: ${tokens.ink};
      font-size: 14px;
      line-height: 1.4;
      font-weight: 560;
      font-variation-settings: normal;
      letter-spacing: normal;
    }
    & > .openui-intelligent-label + * {
      margin-top: calc(${tokens.controlGap} - ${tokens.fieldGap});
    }
  `,
};
