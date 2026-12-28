import { inline } from "../../common/components/Markdown/parse";
import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { title } from "../../components/Title/Title";
import { bind } from "../bind";

export const Title = bind(definitions.Title, (p) => () => {
  const { text, size, color } = p.props;
  return title({ text: inline(str(text)), size, color });
});
