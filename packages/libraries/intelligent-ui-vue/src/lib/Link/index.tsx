import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { Link as LinkView } from "../../components/Link/Link";
import { bind } from "../bind";

// The view adds its own ↗, so a trailing arrow in the text would show twice.
const TRAILING_ARROW = /\s*(?:→|↗|➜|➔|⟶|»|->)\s*$/;

export const Link = bind(definitions.Link, (p) => () => (
  <LinkView url={str(p.props.url)} text={str(p.props.text).replace(TRAILING_ARROW, "")} />
));
