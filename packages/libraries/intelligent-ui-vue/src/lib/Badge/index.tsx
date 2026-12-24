import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { badge } from "../../components/Badge/Badge";
import { bind } from "../bind";

export const Badge = bind(definitions.Badge, (p) => () => {
  const { text, color, icon } = p.props;
  return badge({ text: str(text), color, icon });
});
