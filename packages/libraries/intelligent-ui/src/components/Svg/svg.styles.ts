import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

export const names = { root: "openui-intelligent-svg" } as const;

export const svgStyles = {
  root: css`
    font-variation-settings: normal;
    display: block;
    max-width: 100%;
    height: auto;
    margin-inline: auto;
    overflow: visible;
    /* Labels may hang off the sides; shapes far above or below would cover the blocks around. */
    clip-path: inset(-24px -100vw);
    color: ${tokens.ink};
    /* Coordinates run left to right whatever the page direction, so a label stays where it was drawn. */
    direction: ltr;
  `,
};
