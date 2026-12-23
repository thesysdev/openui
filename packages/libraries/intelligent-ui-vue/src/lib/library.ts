import { createLibrary, type Library } from "@openuidev/vue-lang";
import { componentGroups as allGroups } from "../common/lib/componentGroups";
import { functions } from "../common/lib/functions";
import { Button } from "./Button";
import { Code } from "./Code";
import { Col } from "./Col";
import { Icon } from "./Icon";
import { Link } from "./Link";
import { Markdown } from "./Markdown";
import { MathBlock } from "./Math";
import { Slider } from "./Slider";
import { svgComponents } from "./Svg";
import { Table } from "./Table";
import { Text } from "./Text";

/**
 * The components, in the order a model reads them. Importing this runs no createLibrary, so an app
 * can spread it into its own library or take a subset.
 */
export const intelligentComponents = [
  Col,
  Text,
  Link,
  Markdown,
  Code,
  MathBlock,
  Button,
  Slider,
  Icon,
  Table,
  ...svgComponents,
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
