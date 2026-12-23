// organize-imports-ignore
/**
 * Registers every CSS rule once, in the order the React library does: of two rules that apply
 * equally the later one wins. Rules register when their file is first read, so without this the
 * order would follow whichever component an app imports first. The first line stops the formatter
 * from sorting these.
 */
import "./react-components";

import "./components/Math/math.styles";
import "./components/Icon/icon.styles";
import "./shared/color";
import "./shared/flow.styles";
import "./components/Col/col.styles";
import "./components/Button/button.styles";
import "./components/Code/code.styles";
import "./components/dataTable";
import "./components/Link/link.styles";
import "./components/Markdown/markdown.styles";
import "./components/Field/field.styles";
import "./components/Slider/slider.styles";
import "./components/Svg/svg.styles";
import "./components/Text/text.styles";
