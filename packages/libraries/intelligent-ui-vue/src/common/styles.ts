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
import "./components/Badge/badge.styles";
import "./shared/color";
import "./shared/flow.styles";
import "./components/Col/col.styles";
import "./components/Row/row.styles";
import "./components/Button/button.styles";
import "./components/Code/code.styles";
import "./components/dataTable";
import "./components/Link/link.styles";
import "./components/Markdown/markdown.styles";
import "./components/Caption/caption.styles";
import "./components/Card/card.styles";
import "./components/Carousel/carousel.styles";
import "./components/Celebration/celebration.styles";
import "./components/Field/field.styles";
import "./components/Checkbox/checkbox.styles";
import "./components/Flashcard/flashcard.styles";
import "./components/Form/form.styles";
import "./components/Grid/grid.styles";
import "./components/HtmlView/htmlView.styles";
import "./components/IconButton/iconButton.styles";
import "./components/Photo/photo.styles";
import "./components/Label/label.styles";
import "./components/List/list.styles";
import "./components/Popover/popover.styles";
import "./components/Pressable/pressable.styles";
import "./components/Quote/quote.styles";
import "./components/RadioGroup/radioGroup.styles";
import "./components/SegmentedControl/segmentedControl.styles";
import "./components/Slider/slider.styles";
import "./components/Spacer/spacer.styles";
import "./components/Svg/svg.styles";
import "./components/Text/text.styles";
import "./components/Timer/timer.styles";
import "./components/Title/title.styles";
import "./components/YouTube/youTube.styles";
