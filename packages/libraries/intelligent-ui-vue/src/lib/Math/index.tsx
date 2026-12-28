import { useIsStreaming } from "@openuidev/vue-lang";
import { definitions } from "../../common/lib/definitions";
import { str } from "../../common/shared/text";
import { MathBlock as MathView } from "../../components/Math/Math";
import { bind } from "../bind";

export const MathBlock = bind(definitions.Math, (p) => {
  const streaming = useIsStreaming();
  return () => (
    <MathView tex={str(p.props.tex)} inline={!!p.props.inline} streaming={streaming.value} />
  );
});
