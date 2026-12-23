import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { Code as CodeView } from "../../components/Code/Code";
import { bind } from "../bind";

export const Code = bind(definitions.Code, (p) => () => (
  <CodeView code={str(p.props.code)} language={str(p.props.language)} />
));
