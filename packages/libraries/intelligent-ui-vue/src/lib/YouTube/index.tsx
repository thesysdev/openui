import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { youTube } from "../../components/YouTube/YouTube";
import { bind } from "../bind";

export const YouTube = bind(
  definitions.YouTube,
  (p) => () => youTube({ video: str(p.props.video), title: str(p.props.title) }),
);
