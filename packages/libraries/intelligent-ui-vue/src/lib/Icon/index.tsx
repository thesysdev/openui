import { definitions } from "../../common/lib/definitions";
import { Icon as IconView } from "../../components/Icon/Icon";
import { bind } from "../bind";

export const Icon = bind(definitions.Icon, (p) => () => (
  <IconView name={p.props.name} size={p.props.size} color={p.props.color} />
));
