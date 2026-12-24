import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { Markdown as MarkdownView } from "../../components/Markdown/Markdown";
import { bind } from "../bind";

export const Markdown = bind(definitions.Markdown, (p) => () => (
  <MarkdownView text={str(p.props.text)} />
));
