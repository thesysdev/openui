import { css } from "@openuidev/react-components";
import { containerSizedBody } from "../../shared/flow.styles";
import { tokens } from "../../shared/tokens";

export const names = {
  root: "openui-intelligent-quote",
  text: "openui-intelligent-quote-text",
  cite: "openui-intelligent-quote-cite",
} as const;

export const quoteStyles = {
  root: css`
    box-sizing: border-box;
    font-variation-settings: normal;
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 14px 16px;
    border-inline-start: 3px solid ${tokens.ink};
    border-start-end-radius: 12px;
    border-end-end-radius: 12px;
    background: ${tokens.surface};
  `,
  text: css`
    margin: 0;
    font-size: 16px;
    line-height: 1.6;
    overflow-wrap: anywhere;
    ${containerSizedBody(".openui-intelligent-quote > &")}
  `,
  cite: css`
    overflow-wrap: anywhere;
    color: ${tokens.muted};
    font-size: 13px;
    font-style: normal;
  `,
};
