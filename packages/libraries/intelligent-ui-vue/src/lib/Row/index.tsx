import { definitions } from "../../common/lib/definitions";
import { isElement } from "../../common/lib/schemas";
import { row } from "../../components/Row/Row";
import { bind } from "../bind";

// Only a sequence of numbered markers uses its dividers as horizontal connectors.
function isStepRow(children: unknown) {
  if (!Array.isArray(children) || children.length < 3 || children.length % 2 === 0) return false;
  return children.every((child, index) => {
    if (!isElement(child)) return false;
    if (index % 2) return child.typeName === "Divider";
    let marker = child;
    if (child.typeName === "Box" && child.props["radius"] === "full") {
      const contents = child.props["children"];
      if (!Array.isArray(contents) || contents.length !== 1 || !isElement(contents[0]))
        return false;
      marker = contents[0];
    }
    return marker.typeName === "Text" && marker.props["text"] === String(index / 2 + 1);
  });
}

export const Row = bind(definitions.Row, (p) => () => {
  const { children, gap, align, justify, wrap } = p.props;
  return row({ steps: isStepRow(children), gap, align, justify, wrap }, p.renderNode(children));
});
