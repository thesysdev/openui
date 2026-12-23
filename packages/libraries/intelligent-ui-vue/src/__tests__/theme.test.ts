// organize-imports-ignore
/** Theme values, CSS helpers, and the style tags a ThemeProvider writes are the same as with React. */
// First, as in an app: the CSS rules are registered in the order their files are read.
import "../index";

import { beforeAll, describe, expect, it } from "vitest";
import { h } from "vue";
import {
  defaultDarkTheme,
  defaultLightTheme,
} from "../common/components/ThemeProvider/defaultThemes";
import * as base from "../common/react-components";
import * as color from "../common/shared/color";
import * as props from "../common/shared/props";
import { tokens } from "../common/shared/tokens";
import * as url from "../common/shared/url";
import { ThemeProvider } from "../index";
import { ruleOrder } from "./harness/page";
import { reference } from "./harness/reference";
import { recordTheme } from "./harness/theme";
import { mount, settle, start } from "./harness/vue";

const expected = reference("theme");
start(expected.header.clock);
let mine: Awaited<ReturnType<typeof recordTheme>>;

beforeAll(async () => {
  mine = await recordTheme({
    tokens,
    themes: {
      light: { ...base.defaultLightTheme, ...defaultLightTheme } as Record<string, string>,
      dark: { ...base.defaultDarkTheme, ...defaultDarkTheme } as Record<string, string>,
    },
    helpers: { ...props, ...color, ...url },
    inputs: expected.helpers,
    settle,
    draw: (providers) =>
      mount(() =>
        providers.reduceRight(
          (children, settings) => h(ThemeProvider, settings, { default: () => children }),
          h("p", "Inside"),
        ),
      ),
  });
});

it("has the same values in light and dark", () => {
  expect(mine.light).toEqual(expected.light);
  expect(mine.dark).toEqual(expected.dark);
  expect(mine.defaults).toEqual(expected.defaults);
});

it("turns a program's values into the same CSS", () => {
  expect(Object.keys(mine.helpers)).toEqual(Object.keys(expected.helpers));
  // As JSON, like the recording. It leaves out the functions a lookup finds for "constructor": React
  // draws nothing for those, and neither do `svgAttributes` and `style`.
  expect(JSON.parse(JSON.stringify(mine.helpers))).toEqual(expected.helpers);
});

describe("ThemeProvider", () => {
  it.each(Object.keys(expected.providers))("%s", (name) =>
    expect(mine.providers[name]).toEqual(expected.providers[name]),
  );
});

it("registers its CSS rules in the order React does", () => {
  const { rules } = (globalThis as never as Record<symbol, { rules: string }>)[
    Symbol.for("@openuidev/react-components/styles")
  ];
  const order = ruleOrder(rules);
  const { order: whole } = reference("styles");
  // React has the rules of all its components; the ones here are part of them, in the same order.
  expect(order.filter((name) => !whole.includes(name))).toEqual([]);
  // These are the same as a rule of a component the library does not use, where React registers
  // them. They meet none of the library's own: text cut to one line, tones a Badge never has, and a
  // date field's position.
  const { text, variant } = base.baseTag.tagStyles;
  const { info, success, warning, danger } = variant;
  const moved = [text, info, success, warning, danger, base.baseDatePicker.datePickerStyles.root];
  const own = order.filter((name) => !moved.includes(name));
  expect(own).toEqual(whole.filter((name) => own.includes(name)));
  expect(order.length).toBeGreaterThan(90);
});
