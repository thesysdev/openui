import { css } from "@openuidev/react-components";
import { cardSizedType } from "../../shared/flow.styles";

export const names = { root: "openui-intelligent-grid" } as const;

export const gridStyles = {
  root: css`
    font-variation-settings: normal;
    display: grid;
    min-width: 0;
    grid-template-columns: var(--_openui-intelligent-grid-fixed);
    /* Keep labelled diagrams readable by dropping columns before scaling down. */
    &:has(.openui-intelligent-svg text) {
      grid-template-columns: var(--_openui-intelligent-grid-fill);
    }
    & > * {
      min-width: 0;
    }
    ${cardSizedType("& > .openui-intelligent-flow")}
  `,
};
