import { css } from "@openuidev/react-components";
import { cardSizedType } from "../../shared/flow.styles";

export const names = { root: "openui-intelligent-grid" } as const;

export const gridStyles = {
  root: css`
    font-variation-settings: normal;
    display: grid;
    min-width: 0;
    /* Keep labelled diagrams readable by dropping columns before scaling down. */
    --_openui-intelligent-grid-min: 0px;
    &:has(.openui-intelligent-svg text) {
      --_openui-intelligent-grid-min: 240px;
    }
    & > * {
      min-width: 0;
    }
    ${cardSizedType("& > .openui-intelligent-flow")}
  `,
};
