import { definitions } from "../../common/lib/definitions";
import { box } from "../../components/Box/Box";
import { bind } from "../bind";

export const Box = bind(definitions.Box, (p) => () => box(p.props, p.renderNode(p.props.children)));
