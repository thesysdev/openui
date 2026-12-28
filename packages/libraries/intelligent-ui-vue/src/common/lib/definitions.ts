/**
 * Every component of the library as data: its name, its schema and what the model is told about it.
 * The spec and the system prompt come from this alone, in this order.
 */
import { defineComponent } from "@openuidev/lang-core";
import { BadgeSchema } from "./Badge/schema";
import { BoxSchema } from "./Box/schema";
import { ButtonSchema } from "./Button/schema";
import { CaptionSchema } from "./Caption/schema";
import { CardSchema } from "./Card/schema";
import { CarouselSchema } from "./Carousel/schema";
import { CelebrationSchema } from "./Celebration/schema";
import { ChartSchema } from "./Chart/schema";
import { CheckboxSchema } from "./Checkbox/schema";
import { CodeSchema } from "./Code/schema";
import { ColSchema } from "./Col/schema";
import { DatePickerSchema } from "./DatePicker/schema";
import { DividerSchema } from "./Divider/schema";
import { FlashcardSchema } from "./Flashcard/schema";
import { FormSchema } from "./Form/schema";
import { GridSchema } from "./Grid/schema";
import { HtmlViewSchema } from "./HtmlView/schema";
import { IconSchema } from "./Icon/schema";
import { IconButtonSchema } from "./IconButton/schema";
import { ImageSchema } from "./Image/schema";
import { InputSchema } from "./Input/schema";
import { LabelSchema } from "./Label/schema";
import { LinkSchema } from "./Link/schema";
import { createListSchema, ListItemSchema } from "./List/schema";
import { MarkdownSchema } from "./Markdown/schema";
import { MathSchema } from "./Math/schema";
import { PopoverSchema } from "./Popover/schema";
import { PressableSchema } from "./Pressable/schema";
import { QuoteSchema } from "./Quote/schema";
import { RadioGroupSchema } from "./RadioGroup/schema";
import { RowSchema } from "./Row/schema";
import { SegmentedControlSchema } from "./SegmentedControl/schema";
import { SelectSchema } from "./Select/schema";
import { SliderSchema } from "./Slider/schema";
import { SpacerSchema } from "./Spacer/schema";
import * as svg from "./Svg/shapes";
import { TableSchema } from "./Table/schema";
import { TextSchema } from "./Text/schema";
import { TextAreaSchema } from "./TextArea/schema";
import { TimerSchema } from "./Timer/schema";
import { TitleSchema } from "./Title/schema";
import { YouTubeSchema } from "./YouTube/schema";

const ListItem = defineComponent({
  name: "ListItem",
  props: ListItemSchema,
  description:
    'marker replaces the bullet or number with an exact lowercase Lucide icon name ("globe") or short text such as a time ("09:00"), "✓" or an emoji.',
  component: null,
});

export const definitions = {
  Col: defineComponent({
    name: "Col",
    props: ColSchema,
    description: "Vertical layout. Without gap it spaces blocks like an article.",
    component: null,
  }),
  Row: defineComponent({
    name: "Row",
    props: RowSchema,
    description: "Horizontal layout; items are vertically centered.",
    component: null,
  }),
  Box: defineComponent({
    name: "Box",
    props: BoxSchema,
    description:
      'Flex container, a column by default. radius also clips the content. Count the nulls: width is the 8th argument, so a 220px-wide box is Box([...], null, null, null, null, null, null, "220px") and a 56px circle is Box([...], null, null, null, "purple", "full", null, 56, 56, null, "center", "center").',
    component: null,
  }),
  Grid: defineComponent({
    name: "Grid",
    props: GridSchema,
    description:
      "Equal columns, 1 to 12 (default 2). With minChildWidth (px), columns drop on narrow screens.",
    component: null,
  }),
  Card: defineComponent({
    name: "Card",
    props: CardSchema,
    description: "Panel with a border; soft is a filled panel for summaries.",
    component: null,
  }),
  Carousel: defineComponent({
    name: "Carousel",
    props: CarouselSchema,
    description:
      "Horizontal row that scrolls and snaps, each child an item itemWidth px wide (default 240): photos, cards, options, days.",
    component: null,
  }),
  Popover: defineComponent({
    name: "Popover",
    props: PopoverSchema,
    description:
      'Shows content in a small panel when the trigger is clicked: a definition, a source, details behind an Icon("info", "sm"). The trigger is text or an Icon, never a Button: it is a button already.',
    component: null,
  }),
  Divider: defineComponent({
    name: "Divider",
    props: DividerSchema,
    description: "A thin horizontal rule between blocks.",
    component: null,
  }),
  Spacer: defineComponent({
    name: "Spacer",
    props: SpacerSchema,
    description: "Fills the free space in a Row.",
    component: null,
  }),
  Title: defineComponent({
    name: "Title",
    props: TitleSchema,
    description: "Heading; md for a card title, lg for a section, 2xl for a big number.",
    component: null,
  }),
  Text: defineComponent({
    name: "Text",
    props: TextSchema,
    description:
      'Paragraph; supports **bold**, *italic*, `code` and [links](https://…). text may be a list mixing strings and inline components: [Icon("clock", "sm"), " 25 min · ", Badge("Easy")].',
    component: null,
  }),
  Caption: defineComponent({
    name: "Caption",
    props: CaptionSchema,
    description: "Small secondary text.",
    component: null,
  }),
  Label: defineComponent({
    name: "Label",
    props: LabelSchema,
    description: "Field or group label.",
    component: null,
  }),
  Badge: defineComponent({
    name: "Badge",
    props: BadgeSchema,
    description: "Pill tag; icon is an optional leading lucide name.",
    component: null,
  }),
  Link: defineComponent({
    name: "Link",
    props: LinkSchema,
    description: "Opens an http(s) URL in a new tab.",
    component: null,
  }),
  List: defineComponent({
    name: "List",
    props: createListSchema(ListItem),
    description: "timeline joins the markers with a line.",
    component: null,
  }),
  ListItem,
  Markdown: defineComponent({
    name: "Markdown",
    props: MarkdownSchema,
    description: "Prose with headings, lists, quotes, code and tables.",
    component: null,
  }),
  Quote: defineComponent({
    name: "Quote",
    props: QuoteSchema,
    description: "A quotation or a callout with a side rule; cite names the source.",
    component: null,
  }),
  Code: defineComponent({
    name: "Code",
    props: CodeSchema,
    description: "Code block with a copy button.",
    component: null,
  }),
  Math: defineComponent({
    name: "Math",
    props: MathSchema,
    description:
      'LaTeX formula, e.g. Math("E = mc^2"); inline true to sit in a Text list. Double every backslash: Math("\\\\frac{1}{2}").',
    component: null,
  }),
  Button: defineComponent({
    name: "Button",
    props: ButtonSchema,
    description: "icon is a lucide name. Without an action it sends its label to the assistant.",
    component: null,
  }),
  IconButton: defineComponent({
    name: "IconButton",
    props: IconButtonSchema,
    description: "Round icon-only button; label is read aloud. Needs an action.",
    component: null,
  }),
  Pressable: defineComponent({
    name: "Pressable",
    props: PressableSchema,
    description: "Makes any content clickable, such as a tile or a swatch. Needs an action.",
    component: null,
  }),
  Input: defineComponent({
    name: "Input",
    props: InputSchema,
    description: "Text or number field; a number field stores numbers, and null when emptied.",
    component: null,
  }),
  TextArea: defineComponent({
    name: "TextArea",
    props: TextAreaSchema,
    description: "Multi-line text field; rows is 2 to 20 (default 3).",
    component: null,
  }),
  Select: defineComponent({
    name: "Select",
    props: SelectSchema,
    description: "Dropdown, for long option lists.",
    component: null,
  }),
  SegmentedControl: defineComponent({
    name: "SegmentedControl",
    props: SegmentedControlSchema,
    description:
      "2 to 4 short choices. onChange runs after selection. label names the group for screen readers.",
    component: null,
  }),
  Slider: defineComponent({
    name: "Slider",
    props: SliderSchema,
    description: 'Shows label and value; unit like "%" or "$" formats the value.',
    component: null,
  }),
  Checkbox: defineComponent({
    name: "Checkbox",
    props: CheckboxSchema,
    description:
      "lineThrough strikes the label when checked, for to-do lists. rules takes only required.",
    component: null,
  }),
  RadioGroup: defineComponent({
    name: "RadioGroup",
    props: RadioGroupSchema,
    description: "pills for short choices; cards for choices that need a description line.",
    component: null,
  }),
  DatePicker: defineComponent({
    name: "DatePicker",
    props: DatePickerSchema,
    description: 'Dates, min and max are "YYYY-MM-DD". rules takes only required.',
    component: null,
  }),
  Timer: defineComponent({
    name: "Timer",
    props: TimerSchema,
    description:
      "Countdown with start, pause and reset. It counts the bound seconds down to 0, so other statements can react, e.g. $left == 0.",
    component: null,
  }),
  Form: defineComponent({
    name: "Form",
    props: FormSchema,
    description:
      'Form([fields]) or Form("contact", [fields]) groups fields; their values go with any @ToAssistant inside, once every field\'s rules pass.',
    component: null,
  }),
  Image: defineComponent({
    name: "Image",
    props: ImageSchema,
    description:
      "Photo from a URL the user or a tool gave; never invent a URL. Provide alt text unless decorative. If it fails to load, an empty photo placeholder shows. aspectRatio is 0.2 to 5 (default 1.5).",
    component: null,
  }),
  Icon: defineComponent({
    name: "Icon",
    props: IconSchema,
    description: 'Lucide icon by name, e.g. "map-pin".',
    component: null,
  }),
  Table: defineComponent({
    name: "Table",
    props: TableSchema,
    description:
      'Each row lists its cells in column order; a cell may be a component. Number columns align right: put the unit in the column header and plain numbers in the cells, e.g. "Time (min)" with 35, not "35 min".',
    component: null,
  }),
  Chart: defineComponent({
    name: "Chart",
    props: ChartSchema,
    description:
      'Rows of data; x is the category key (a number key for scatter), series the value keys (default: every number key). format applies to pie and donut only: "percent" shows each slice as a share of the total, "number" its value. stacked stacks bar and area series. height sets the plot height in px; pie and donut ignore it and size themselves.',
    component: null,
  }),
  YouTube: defineComponent({
    name: "YouTube",
    props: YouTubeSchema,
    description:
      "Embedded YouTube video by an id or URL the user or a tool gave; never invent or recall an id. Without one, use no YouTube: say what to search for.",
    component: null,
  }),
  Flashcard: defineComponent({
    name: "Flashcard",
    props: FlashcardSchema,
    description:
      "Card that flips between front and back when tapped. Put several in a Carousel or Grid.",
    component: null,
  }),
  Celebration: defineComponent({
    name: "Celebration",
    props: CelebrationSchema,
    description:
      "Bursts confetti when its condition turns true, e.g. Celebration($score == 5) at the end of a quiz.",
    component: null,
  }),
  Svg: svg.Svg,
  Circle: svg.Circle,
  Ellipse: svg.Ellipse,
  Rect: svg.Rect,
  Line: svg.Line,
  Path: svg.Path,
  Polyline: svg.Polyline,
  Polygon: svg.Polygon,
  SvgText: svg.SvgText,
  G: svg.G,
  HtmlView: defineComponent({
    name: "HtmlView",
    props: HtmlViewSchema,
    description:
      "Sandboxed HTML page with inline JS, for games and canvas. No network except script CDNs. Keep controls inside the html or explicitly pass numeric data as the fourth argument, e.g. {level: $level}. Listen for message events from parent and read event.data.level. Fits its content unless height is set.",
    component: null,
  }),
};
