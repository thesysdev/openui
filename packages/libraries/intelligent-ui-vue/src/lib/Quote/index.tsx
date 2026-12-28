import { inline } from "../../common/components/Markdown/parse";
import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { quote } from "../../components/Quote/Quote";
import { bind } from "../bind";

export const Quote = bind(definitions.Quote, (p) => () => {
  const { text, cite } = p.props;
  return quote({ text: inline(str(text)), cite: cite ? inline(str(cite)) : undefined });
});
