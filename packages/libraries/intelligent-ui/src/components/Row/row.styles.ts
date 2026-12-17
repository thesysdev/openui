import { css } from "@openuidev/react-components";
import { tokens } from "../../shared/tokens";

const PHOTO = ".openui-intelligent-photo";
const BADGE = ".openui-intelligent-badge";
const CARD = ".openui-intelligent-card";
const COL = ".openui-intelligent-col";
const SPACER = ".openui-intelligent-spacer";
const BUTTON = ".openui-intelligent-button";
const BUTTON_BLOCK = ".openui-intelligent-button--block";
const FLEX_BOX = ".openui-intelligent-box--flex";
const FIXED_BOX = ".openui-intelligent-box--fixed";
const CAPTION = ".openui-intelligent-caption";
const FIELD = ".openui-intelligent-field";
const FIELD_LABEL = ".openui-intelligent-field-label";
const BOX = ".openui-intelligent-box";
const CODE = ".openui-intelligent-code";
// No commas: goober splits a selector on them.
const FOOT_IS_BOX = ":not(:has(.openui-intelligent-field-error)):not(:has(.openui-text-area))";
const BUTTON_HEIGHT = "var(--_openui-intelligent-button-height, 36px)";
const PHOTO_BOX = ".openui-intelligent-box:has(> .openui-intelligent-photo:only-child)";
const ICON_BUTTON = ".openui-intelligent-icon-button";
const SEGMENTED = ".openui-intelligent-segmented-control";
// A field beside them, bare or labelled, directly or in a Box; one :has() each, as goober needs.
const FIELDS = [FIELD, ".openui-input", ".openui-intelligent-field-control"].flatMap((field) => [
  field,
  `${BOX} > ${field}`,
]);

export const names = { root: "openui-intelligent-row" } as const;

/**
 * Not flat, because the children are the model's. The media row sets a photo beside text: a fixed
 * 4:3, a third of the row (120-200px), 16px from text that starts at the photo's top edge. It needs
 * !important because a Row's gap and alignment, and a photo's size, are inline styles.
 */
export const rowStyles = {
  root: css`
    font-variation-settings: normal;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    min-width: 0;
    & > * {
      min-width: 0;
    }
    /* A badge beside text drops to the next line before the text breaks mid-word. */
    &:has(> ${BADGE}) {
      flex-wrap: wrap;
    }
    /* Cards in a row share its height and wrap when narrow, rather than squeezing to a word a line. */
    &:has(> ${CARD}) {
      flex-wrap: wrap;
      align-items: stretch !important;
    }
    & > ${CARD} {
      flex: 1 1 7rem;
    }
    /* A row of fixed-width boxes (day tiles, swatches) wraps instead of widening the page. */
    &:not(:has(> :not(${FIXED_BOX}))):has(> ${FIXED_BOX}),
    &:has(> ${FIXED_BOX} ~ ${FIXED_BOX} ~ ${FIXED_BOX}) {
      flex-wrap: wrap;
    }
    /* A row of only buttons wraps when narrow; full-width buttons share the row. */
    &:not(:has(> :not(${BUTTON}):not(${SPACER}))):has(> ${BUTTON}) {
      flex-wrap: wrap;
    }
    /* A Row's own align places its Buttons too. */
    &[style*="align-items"] > ${BUTTON}.openui-button {
      align-self: auto;
    }
    /* Stretch the row's fields, but keep their action button at control height. */
    &[style*="stretch"]:has(> ${FIELD})
      > ${BUTTON}.openui-button,
      &[style*="stretch"]:has(> ${BOX} > ${FIELD})
      > ${BUTTON}.openui-button {
      align-self: flex-end;
    }
    /* Otherwise a Button beside a field lines up with the field's 40px box, not its label or error. */
    &:not([style*="align-items"]):has(> ${FIELD}) > ${BUTTON}.openui-button {
      align-self: flex-start;
      margin-block: calc((40px - ${BUTTON_HEIGHT}) / 2);
    }
    &:not([style*="align-items"]):has(> ${BOX} > ${FIELD}) > ${BUTTON}.openui-button {
      align-self: flex-start;
      margin-block: calc((40px - ${BUTTON_HEIGHT}) / 2);
    }
    &:not([style*="align-items"]):has(> ${FIELD} > ${FIELD_LABEL}) > ${BUTTON}.openui-button {
      margin-top: calc(1.4 * 14px + 8px + (40px - ${BUTTON_HEIGHT}) / 2);
    }
    &:not([style*="align-items"]):has(> ${BOX} > ${FIELD} > ${FIELD_LABEL})
      > ${BUTTON}.openui-button {
      margin-top: calc(1.4 * 14px + 8px + (40px - ${BUTTON_HEIGHT}) / 2);
    }
    /* It keeps its label's width, so a field beside it cannot break the label mid-word. */
    & > ${BUTTON}${BUTTON_BLOCK} {
      flex: 1 0 auto;
      width: auto;
    }
    /* A flex box beside other content keeps its content's width; a chart, which has none, a share. */
    &:has(> :not(${FLEX_BOX})) > :is(${FLEX_BOX}) {
      min-width: auto;
      /* Caps that width, so a long URL or code line wraps or scrolls inside the row. */
      max-width: calc(100% - 3rem);
    }
    /* Beside only buttons, the buttons drop below when the box's content cannot share the line. */
    &:not(:has(> :not(${FLEX_BOX}):not(${BUTTON}):not(${SPACER}))):has(> ${FLEX_BOX}) {
      flex-wrap: wrap;
    }
    /* Code scrolls inside its box, so its long lines do not set the box's width. */
    &:has(> :not(${FLEX_BOX})) > :is(${FLEX_BOX}):has(${CODE}) {
      min-width: 0;
    }
    &:has(> :not(${FLEX_BOX})) > ${FLEX_BOX} :is(*) {
      overflow-wrap: break-word;
    }
    /* A chart and its explanation can stack when the legend needs the row. */
    &:has(> ${FLEX_BOX} [class*="chart"]) {
      flex-wrap: wrap;
    }
    &:has(> :not(${FLEX_BOX})) > :is(${FLEX_BOX}):has([class*="chart"]) {
      min-width: min(100%, 14rem);
      max-width: 100%;
    }
    &:has(> ${FLEX_BOX} [class*="chart"]) > ${COL}:not(${FLEX_BOX}) {
      flex: 1 1 12rem;
    }
    /* A label before a spacer may wrap between words, but a long value never breaks a word in it. */
    & > ${CAPTION}:has(~ ${SPACER}) {
      min-width: auto;
      max-width: 50%;
      overflow-wrap: break-word;
    }
    /* Let long reference values wrap in the space left by the label. */
    &:has(> ${CAPTION} ~ ${SPACER}) > ${SPACER} ~ * {
      min-width: 0;
      max-width: 70%;
      overflow-wrap: anywhere;
    }
    /* A Divider between items in a row is a vertical rule, not a line that takes the width. */
    & > .openui-separator[data-orientation] {
      flex: none;
      align-self: stretch;
      width: 1px;
      height: auto;
    }
    /* Between numbered step markers the rule connects their centres. */
    &[data-steps] > .openui-separator[data-orientation] {
      flex: 1;
      align-self: center;
      width: auto;
      height: 1px;
    }
    /* Beside a field, a Button, IconButton or SegmentedControl is the field's 40px tall. */
    ${FIELDS.map(
      (field) => `
    &:has(> ${field}) > ${BUTTON} {
      --_openui-intelligent-button-height: 40px;
      min-height: 40px;
    }
    &:has(> ${field}) > ${SEGMENTED} {
      min-height: 40px;
    }
    &:has(> ${field}) > ${ICON_BUTTON} {
      width: 40px;
      height: 40px;
    }`,
    ).join("")}
    /* Without the Row's own align, they line up with the field's box as a Button does. */
    ${[ICON_BUTTON, SEGMENTED]
      .map(
        (control) => `
    &:not([style*="align-items"]):has(> ${FIELD}) > ${control} {
      align-self: flex-start;
    }
    &:not([style*="align-items"]):has(> ${BOX} > ${FIELD}) > ${control} {
      align-self: flex-start;
    }
    &:not([style*="align-items"]):has(> ${FIELD} > ${FIELD_LABEL}) > ${control} {
      margin-top: calc(1.4 * 14px + 8px);
    }
    &:not([style*="align-items"]):has(> ${BOX} > ${FIELD} > ${FIELD_LABEL}) > ${control} {
      margin-top: calc(1.4 * 14px + 8px);
    }`,
      )
      .join("")}
    /* With only labelled fields and controls in the row, its foot is the field's box however many
       lines the label takes; an error or a TextArea there keeps the rule above. */
    ${[`${BUTTON}.openui-button`, ICON_BUTTON, SEGMENTED]
      .flatMap((control) => [FIELD, `${BOX} > ${FIELD}`].map((field) => [control, field]))
      .map(
        ([control, field]) => `
    &:not([style*="align-items"])${FOOT_IS_BOX}:not(:has(> ${BOX} > :not(${FIELD}))):not(:has(> :not(${FIELD}):not(${BOX}):not(${BUTTON}):not(${ICON_BUTTON}):not(${SEGMENTED}))):has(> ${field} > ${FIELD_LABEL}) > ${control} {
      align-self: flex-end;
      margin-block: 0;
    }`,
      )
      .join("")}
    /* A column pushed to the far side drops below when it no longer fits beside the rest. */
    &:has(> ${SPACER}):has(> ${COL}) {
      flex-wrap: wrap;
    }
    &:has(> ${PHOTO}) {
      align-items: flex-start !important;
      gap: ${tokens.spaceGroupLg} !important;
    }
    & > ${PHOTO}, & > ${PHOTO_BOX} {
      flex: none !important;
      width: clamp(120px, 33%, 200px) !important;
    }
    /* A row of only photos wraps, and each keeps its own aspect ratio. */
    &:not(:has(> :not(${PHOTO}))):has(> ${PHOTO}) {
      flex-wrap: wrap;
    }
    & > .openui-intelligent-box > ${PHOTO}:only-child {
      aspect-ratio: 4 / 3 !important;
      height: auto !important;
    }
    &:has(> :not(${PHOTO})) > :is(${PHOTO}) {
      aspect-ratio: 4 / 3 !important;
      height: auto !important;
    }
  `,
};
