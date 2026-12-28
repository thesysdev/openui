import { definitions } from "../../common/lib/definitions";
import { Col as ColView } from "../../components/Col/Col";
import { RootTheme } from "../../components/ThemeProvider/ThemeProvider";
import { bind } from "../bind";

export const Col = bind(definitions.Col, (p) => {
  const col = () => (
    <ColView gap={p.props.gap} align={p.props.align}>
      {() => p.renderNode(p.props.children)}
    </ColView>
  );
  // A response's root brings the library's default ThemeProvider when there is none above it.
  // Only the root: a wrapper inside a Card would sit where its spacing rules expect the Col.
  return () => (p.statementId === "root" ? <RootTheme>{col}</RootTheme> : col());
});
