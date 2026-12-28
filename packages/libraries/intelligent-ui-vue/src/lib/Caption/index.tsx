import { inline } from "../../common/components/Markdown/parse";
import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { caption } from "../../components/Caption/Caption";
import { bind } from "../bind";

export const Caption = bind(
  definitions.Caption,
  (p) => () => caption({ text: inline(str(p.props.text)), color: p.props.color }),
);
