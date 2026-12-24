import { definitions } from "../../common/lib/definitions";
import { card } from "../../components/Card/Card";
import { bind } from "../bind";

export const Card = bind(
  definitions.Card,
  (p) => () => card(p.props, p.renderNode(p.props.children)),
);
