import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { label } from "../../components/Label/Label";
import { bind } from "../bind";

export const Label = bind(definitions.Label, (p) => () => label(str(p.props.text)));
