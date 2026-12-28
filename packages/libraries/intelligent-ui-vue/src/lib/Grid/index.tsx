import { definitions } from "../../common/lib/definitions";
import { isElement } from "../../common/lib/schemas";
import { grid } from "../../components/Grid/Grid";
import { bind } from "../bind";

// Cards three or more across get too narrow on a phone, so they drop columns as minChildWidth does.
const CARD_MIN = 140;
const cardsOnly = (children: unknown) =>
  Array.isArray(children) &&
  children.length > 0 &&
  children.every((c) => isElement(c) && c.typeName === "Card");

export const Grid = bind(definitions.Grid, (p) => () => {
  const { children, columns, gap, minChildWidth } = p.props;
  const floor = (columns ?? 2) >= 3 && cardsOnly(children) ? CARD_MIN : undefined;
  return grid({ columns, gap, minChildWidth: minChildWidth ?? floor }, p.renderNode(children));
});
