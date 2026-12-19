import { css } from "@openuidev/react-components";
import { containerSizedBody } from "../../shared/flow.styles";
import { tokens } from "../../shared/tokens";

export const names = {
  root: "openui-intelligent-markdown",
  strong: "openui-intelligent-markdown-strong",
  code: "openui-intelligent-markdown-code",
  block: "openui-intelligent-markdown-block",
  heading: "openui-intelligent-markdown-heading",
  headingLevel: {
    1: "openui-intelligent-markdown-heading--level-1",
    2: "openui-intelligent-markdown-heading--level-2",
    3: "openui-intelligent-markdown-heading--level-3",
    4: "openui-intelligent-markdown-heading--level-4",
  },
  list: "openui-intelligent-markdown-list",
  listItem: "openui-intelligent-markdown-list-item",
  quote: "openui-intelligent-markdown-quote",
  codeBlock: "openui-intelligent-markdown-code-block",
  rule: "openui-intelligent-markdown-rule",
  tableScroll: "openui-intelligent-markdown-table-scroll",
  table: "openui-intelligent-markdown-table",
} as const;

const GAP = "--_openui-intelligent-markdown-gap";

/**
 * A ChatGPT-like rhythm: paragraphs 16/1.65 with 12px between blocks, more air above a heading than
 * below it, lists tucked under their lead-in. The renderer picks each block's gap from its neighbour.
 */
export const markdownStyles = {
  root: css`
    font-variation-settings: normal;
    --_openui-intelligent-strong-weight: 640;
    display: flex;
    flex-direction: column;
    min-width: 0;
    font-size: 16px;
    line-height: 1.65;
    overflow-wrap: anywhere;
    ${containerSizedBody("&")}
  `,
  /* Text, Caption, List and Markdown set the weight; elsewhere bold stays the browser's bolder. */
  strong: css`
    font-weight: var(--_openui-intelligent-strong-weight, bolder);
  `,
  code: css`
    box-sizing: border-box;
    padding: 1px 5px;
    border-radius: 5px;
    background: ${tokens.surface};
    font-family: ${tokens.mono};
    font-size: 0.88em;
  `,
  block: css`
    margin: var(${GAP}, 0) 0 0;
  `,
  gap: {
    list: css`
      ${GAP}: 6px;
    `,
    afterHeading: css`
      ${GAP}: 8px;
    `,
    normal: css`
      ${GAP}: 12px;
    `,
    beforeHeading: css`
      ${GAP}: 26px;
    `,
  },
  heading: css`
    font-weight: 640;
    color: ${tokens.ink};
  `,
  headingLevel: {
    1: css`
      font-size: 22px;
      letter-spacing: -0.5px;
      line-height: 1.3;
    `,
    2: css`
      font-size: 19px;
      letter-spacing: -0.3px;
      line-height: 1.35;
    `,
    3: css`
      font-size: 16px;
      line-height: 1.4;
    `,
    4: css`
      font-size: 16px;
      line-height: 1.4;
    `,
  },
  list: css`
    box-sizing: border-box;
    padding-inline-start: 1.4em;
    display: flex;
    flex-direction: column;
    gap: 6px;
  `,
  listItem: css`
    box-sizing: border-box;
    padding-inline-start: 2px;
    &::marker {
      color: ${tokens.muted};
    }
  `,
  orderedItem: css`
    &::marker {
      font-variant-numeric: tabular-nums;
      font-weight: 560;
    }
  `,
  quote: css`
    box-sizing: border-box;
    padding: 14px 16px;
    border-inline-start: 3px solid ${tokens.ink};
    border-start-end-radius: 12px;
    border-end-end-radius: 12px;
    background: ${tokens.surface};
    color: ${tokens.ink};
  `,
  codeBlock: css`
    box-sizing: border-box;
    padding: 14px 16px;
    overflow-x: auto;
    border-radius: ${tokens.radiusMd};
    background: ${tokens.surface};
    font: 13px/1.6 ${tokens.mono};
  `,
  rule: css`
    box-sizing: border-box;
    width: 100%;
    height: 0;
    margin: var(${GAP}, 20px) 0 20px;
    border: 0;
    border-top: 1px solid ${tokens.border};
  `,
};
