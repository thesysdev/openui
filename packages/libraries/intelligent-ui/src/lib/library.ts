import { createLibrary, type Library } from "@openuidev/react-lang";
import { intelligentComponents } from "./defineComponents";
import { functions } from "./functions";

export const componentGroups = [
  {
    name: "Layout",
    components: ["Col", "Row", "Box", "Grid", "Card", "Carousel", "Popover", "Divider", "Spacer"],
    notes: [
      '- gap and padding count 4px steps. Length is px or a CSS length like "50%". Radius is "sm", "md", "lg", "xl", "full" or px.',
      '- Color is "ink", "muted", "faint", "surface", "info", "success", "warning", "danger", "purple", "pink", "chart1" to "chart6", or a CSS color. As a background, status colors are soft tints. "info" is neutral ink; to highlight part of a drawing or an icon, use a chart color. "surface" is a faint see-through tint: only a background or fill, never for text, icons or a shape that must cover another. Text in a Box with a colored background needs no color; a readable one is picked.',
    ],
  },
  {
    name: "Text",
    components: [
      "Title",
      "Text",
      "Caption",
      "Label",
      "Badge",
      "Link",
      "List",
      "ListItem",
      "Markdown",
      "Quote",
      "Code",
      "Math",
    ],
  },
  {
    name: "Inputs",
    components: [
      "Button",
      "IconButton",
      "Pressable",
      "Input",
      "TextArea",
      "Select",
      "SegmentedControl",
      "Slider",
      "Checkbox",
      "RadioGroup",
      "DatePicker",
      "Timer",
      "Form",
    ],
    notes: [
      "- An input's first argument is its value, usually a $variable that other statements read.",
      '- Every input either changes something shown on the page, or sits in a Form whose submit Button sends a short first-person @ToAssistant ("Help me choose a bike"); the form values go with it. No dead inputs.',
      '- In a Form, a field\'s last argument rules is checked before the form sends, and an error shows under the field. Rules is {required?, min?, max?, minLength?, maxLength?, email?, url?, numeric?, pattern?}: Input($email, "Email", "text", null, {required: true, email: true}).',
    ],
  },
  {
    name: "Media and data",
    components: ["Image", "Icon", "Table", "Chart", "YouTube"],
  },
  { name: "Play", components: ["Flashcard", "Celebration"] },
  {
    name: "Drawing",
    components: [
      "Svg",
      "G",
      "Circle",
      "Ellipse",
      "Rect",
      "Line",
      "Path",
      "Polyline",
      "Polygon",
      "SvgText",
      "HtmlView",
    ],
  },
];

/**
 * Standalone library keyed on `Col` as root.
 *
 * Callers that need a prompt pass `promptOptions` to
 * `library.prompt()`.
 */
// Typed by hand: inferred, the published declaration printed `undefined<…>`, which doesn't parse.
export const library: Required<Library> = createLibrary({
  root: "Col",
  components: intelligentComponents,
  functions,
  componentGroups,
});
