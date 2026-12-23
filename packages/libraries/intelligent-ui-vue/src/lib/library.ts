import { createLibrary, type Library } from "@openuidev/vue-lang";
import { componentGroups as allGroups } from "../common/lib/componentGroups";
import { functions } from "../common/lib/functions";
import { Badge } from "./Badge";
import { Box } from "./Box";
import { Button } from "./Button";
import { Caption } from "./Caption";
import { Card } from "./Card";
import { Carousel } from "./Carousel";
import { Celebration } from "./Celebration";
import { Chart } from "./Chart";
import { Checkbox } from "./Checkbox";
import { Code } from "./Code";
import { Col } from "./Col";
import { DatePicker } from "./DatePicker";
import { Divider } from "./Divider";
import { Flashcard } from "./Flashcard";
import { Form } from "./Form";
import { Grid } from "./Grid";
import { HtmlView } from "./HtmlView";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { Image } from "./Image";
import { Input } from "./Input";
import { Label } from "./Label";
import { Link } from "./Link";
import { List, ListItem } from "./List";
import { Markdown } from "./Markdown";
import { MathBlock } from "./Math";
import { Popover } from "./Popover";
import { Pressable } from "./Pressable";
import { Quote } from "./Quote";
import { RadioGroup } from "./RadioGroup";
import { Row } from "./Row";
import { SegmentedControl } from "./SegmentedControl";
import { Select } from "./Select";
import { Slider } from "./Slider";
import { Spacer } from "./Spacer";
import { svgComponents } from "./Svg";
import { Table } from "./Table";
import { Text } from "./Text";
import { TextArea } from "./TextArea";
import { Timer } from "./Timer";
import { Title } from "./Title";
import { YouTube } from "./YouTube";

/**
 * The components, in the order a model reads them. Importing this runs no createLibrary, so an app
 * can spread it into its own library or take a subset.
 */
export const intelligentComponents = [
  Col,
  Row,
  Box,
  Grid,
  Card,
  Carousel,
  Popover,
  Divider,
  Spacer,
  Title,
  Text,
  Caption,
  Label,
  Badge,
  Link,
  List,
  ListItem,
  Markdown,
  Quote,
  Code,
  MathBlock,
  Button,
  IconButton,
  Pressable,
  Input,
  TextArea,
  Select,
  SegmentedControl,
  Slider,
  Checkbox,
  RadioGroup,
  DatePicker,
  Timer,
  Form,
  Image,
  Icon,
  Table,
  Chart,
  YouTube,
  Flashcard,
  Celebration,
  ...svgComponents,
  HtmlView,
];

const built = new Set(intelligentComponents.map((component) => component.name));

/** Components by purpose, with the notes a model gets on each group. */
export const componentGroups = allGroups
  .map((group) => ({ ...group, components: group.components.filter((name) => built.has(name)) }))
  .filter((group) => group.components.length > 0);

/** The library, keyed on `Col` as root. An app that needs a prompt passes `promptOptions` to `library.prompt()`. */
export const library: Required<Library> = createLibrary({
  root: "Col",
  components: intelligentComponents,
  functions,
  componentGroups,
});
