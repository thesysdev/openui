import { css } from "@openuidev/react-components";

export const names = {
  root: "openui-intelligent-col",
  center: "openui-intelligent-col--center",
  end: "openui-intelligent-col--end",
} as const;

export const colStyles = {
  root: css`
    font-variation-settings: normal;
    display: flex;
    flex-direction: column;
    min-width: 0;
  `,
};
