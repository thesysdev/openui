/**
 * What this package takes from OpenUI's React packages, and whether React has changed since.
 *
 *   pnpm run check:copied            reports files that are behind React's
 *   pnpm run check:copied --write    copies them again
 *
 * COPIED files hold no React. They are React's files with other import lines and nothing else, so
 * never edit them here: change React's file and copy it again. PORTED files are written for Vue;
 * for those the script only says that React's version has changed since it was last compared
 * (scripts/ported.json holds its hash).
 *
 * This is not part of `ci`: a change to the React library must not fail its own pull request.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import * as prettier from "prettier";

const here = fileURLToPath(new URL(".", import.meta.url));
const libraries = join(here, "../..");
const common = join(here, "../src/common");
const SOURCES = {
  library: join(libraries, "intelligent-ui/src"),
  components: join(libraries, "../react-components/src"),
};

const schemas = [
  ...["Badge", "Box", "Button", "Caption", "Card", "Carousel", "Celebration", "Chart", "Checkbox"],
  ...["Code", "Col", "DatePicker", "Divider", "Flashcard", "Form", "Grid", "HtmlView", "Icon"],
  ...["IconButton", "Image", "Input", "Label", "Link", "List", "Markdown", "Math", "Popover"],
  ...["Pressable", "Quote", "RadioGroup", "Row", "SegmentedControl", "Select", "Slider", "Spacer"],
  ...["Table", "Text", "TextArea", "Timer", "Title", "YouTube"],
].map((name) => `lib/${name}/schema.ts`);

/** Files without React: by package, relative to its src. */
const COPIED = {
  library: [
    ...["color", "flow.styles", "props", "text", "tokens", "url"].map((n) => `shared/${n}.ts`),
    ...[
      ...[
        "Badge",
        "Box",
        "Button",
        "Caption",
        "Card",
        "Carousel",
        "Celebration",
        "Checkbox",
        "Code",
        "Col",
        "Field",
        "Flashcard",
        "Form",
        "Grid",
        "HtmlView",
      ],
      ...[
        "Icon",
        "IconButton",
        "Label",
        "Link",
        "List",
        "Markdown",
        "Math",
        "Photo",
        "Popover",
        "Pressable",
        "Quote",
        "RadioGroup",
        "Row",
      ],
      ...["SegmentedControl", "Slider", "Spacer", "Svg", "Text", "Timer", "Title", "YouTube"],
    ].map((name) => `components/${name}/${name[0].toLowerCase()}${name.slice(1)}.styles.ts`),
    "components/ThemeProvider/defaultThemes.ts",
    ...["colors", "data", "dates", "helpers", "index", "lists", "numbers", "text"].map(
      (name) => `lib/functions/${name}.ts`,
    ),
    "lib/prompt-options/index.ts",
    "lib/Svg/helpers.ts",
    ...schemas,
  ],
  components: [
    ...["css", "defaults", "styleTag"].map((name) => `styles/${name}.ts`),
    ...["Button", "Carousel", "IconButton", "Input", "Label", "Separator", "Tag", "TextArea"].map(
      (name) => `components/${name}/${name[0].toLowerCase()}${name.slice(1)}.styles.ts`,
    ),
    ...["Calendar", "CheckBoxItem", "DatePicker", "OptionCards", "RadioGroup"].map(
      (name) => `components/${name}/${name[0].toLowerCase()}${name.slice(1)}.styles.ts`,
    ),
    ...["RadioItem", "Select"].map(
      (name) => `components/${name}/${name[0].toLowerCase()}${name.slice(1)}.styles.ts`,
    ),
    ...["table", "tableCell", "tableHead"].map((name) => `components/Table/${name}.styles.ts`),
    ...["Area", "Bar", "Line", "Pie", "Scatter"].map(
      (name) => `components/Charts/${name}Chart/${name.toLowerCase()}Chart.styles.ts`,
    ),
    ...[
      "animations/drawLine.styles",
      "animations/fadeAppear.styles",
      "cartesian/roundedBarPath",
    ].map((name) => `components/Charts/shared/${name}.ts`),
    ...["chartBase.styles", "chartBaseDeclarations", "chartTypography"].map(
      (name) => `components/Charts/shared/${name}.ts`,
    ),
    ...[
      "DefaultLegend/defaultLegend",
      "PortalTooltip/portalTooltip",
      "StackedLegend/stackedLegend",
    ].map((name) => `components/Charts/shared/core/${name}.styles.ts`),
    "components/Charts/shared/core/PortalTooltip/utils/index.ts",
    ...["labelWrap", "layoutNumericXTicks", "styleUtils"].map(
      (name) => `components/Charts/utils/${name}.ts`,
    ),
    ...["defaultTheme", "swatches", "types", "utils"].map(
      (name) => `components/ThemeProvider/${name}.ts`,
    ),
    ...["categoryFallbacks", "iconNames"].map((name) => `components/_shared/icons/${name}.ts`),
    "utils/browserApis.ts",
  ],
};

/** React's file, and the file here that does the same. */
const PORTED = {
  library: {
    "lib/schemas.ts": "common/lib/schemas.ts",
    "lib/controls.ts": "lib/controls.ts",
    "lib/library.ts": "lib/library.ts",
    "lib/defineComponents.ts": "common/lib/definitions.ts",
    "shared/dir.ts": "common/shared/dir.ts",
    "shared/radioKeys.ts": "common/shared/radioKeys.ts",
    "components/DataTable.tsx": "components/DataTable.tsx",
    "components/Markdown/markdownBlocks.tsx": "common/components/Markdown/parse.ts",
    "components/Math/Math.tsx": "common/components/Math/tex.ts",
    "components/HtmlView/HtmlView.tsx": "components/HtmlView/HtmlView.tsx",
    "components/ThemeProvider/ThemeProvider.tsx": "components/ThemeProvider/ThemeProvider.tsx",
    "components/Icon/Glyph.tsx": "components/Icon/Glyph.tsx",
    "shared/useThemeMode.ts": "components/ThemeProvider/ThemeProvider.tsx",
    ...Object.fromEntries(
      [
        ...[
          "Badge",
          "Box",
          "Button",
          "Caption",
          "Card",
          "Carousel",
          "Checkbox",
          "Code",
          "Col",
          "Field",
          "Form",
          "Grid",
          "Icon",
          "IconButton",
        ],
        ...[
          "Link",
          "List",
          "Markdown",
          "Popover",
          "Pressable",
          "Quote",
          "RadioGroup",
          "Row",
          "SegmentedControl",
          "Slider",
          "Spacer",
          "Svg",
        ],
        ...["Celebration", "Flashcard", "Photo", "Text", "Timer", "Title", "YouTube"],
      ].map((name) => [`components/${name}/${name}.tsx`, `components/${name}/${name}.tsx`]),
    ),
    ...Object.fromEntries(
      [
        ...["Badge", "Box", "Button", "Caption", "Card", "Carousel", "Checkbox", "Code", "Col"],
        ...["DatePicker", "Divider", "RadioGroup", "SegmentedControl", "Select", "Timer"],
        ...["Form", "Grid", "Icon", "IconButton", "Input", "Label", "Link", "List", "Markdown"],
        ...["Math", "Popover", "Pressable", "Quote", "Row", "Slider", "Spacer", "Table", "Text"],
        ...["TextArea", "Title", "Celebration", "Chart", "Flashcard", "HtmlView", "Image"],
        ...["YouTube"],
      ].map((name) => [`lib/${name}/index.tsx`, `lib/${name}/index.tsx`]),
    ),
    ...Object.fromEntries(
      [
        ...["Circle", "Ellipse", "G", "Line", "Path", "Polygon", "Polyline", "Rect", "Svg"],
        ...["SvgText", "standalone"],
      ].map((name) => [`lib/Svg/${name}.tsx`, "common/lib/Svg/shapes.ts"]),
    ),
  },
  components: {
    "components/Button/Button.tsx": "components/Button/Button.tsx",
    "components/Calendar/Calendar.tsx": "components/DatePicker/Calendar.tsx",
    "components/Calendar/components/helperComponents.tsx": "components/DatePicker/Calendar.tsx",
    "components/Carousel/Carousel.tsx": "components/Carousel/Carousel.tsx",
    "components/Charts/AreaChart/AreaChart.tsx": "components/Chart/CartesianChart.tsx",
    "components/Charts/BarChart/BarChart.tsx": "components/Chart/CartesianChart.tsx",
    "components/Charts/LineChart/LineChart.tsx": "components/Chart/CartesianChart.tsx",
    "components/Charts/PieChart/PieChart.tsx": "components/Chart/PieChart.tsx",
    "components/Charts/PieChart/parts/PieSlices.tsx": "components/Chart/PieChart.tsx",
    "components/Charts/ScatterChart/ScatterChart.tsx": "components/Chart/ScatterChart.tsx",
    "components/Charts/shared/core/DefaultLegend/DefaultLegend.tsx": "components/Chart/Legend.tsx",
    "components/Charts/shared/core/PortalTooltip/ChartTooltip.tsx": "components/Chart/Tooltip.tsx",
    "components/Charts/shared/core/StackedLegend/ChartWithStackedLegend.tsx":
      "components/Chart/StackedLegend.tsx",
    "components/Charts/shared/core/StackedLegend/StackedLegend.tsx":
      "components/Chart/StackedLegend.tsx",
    "components/Charts/shared/core/StackedLegend/StackedLegendView.tsx":
      "components/Chart/StackedLegend.tsx",
    // What the charts above are made of, for the parts this library draws itself.
    ...Object.fromEntries(
      Object.entries({
        CartesianChart: [
          ...["AreaChart/parts/AreaSeries.tsx", "AreaChart/parts/GradientDefs.tsx"],
          ...["BarChart/parts/BarSeries.tsx", "BarChart/parts/Crosshair.tsx"],
          ...["BarChart/parts/verticalBarRadii.ts", "LineChart/parts/LineSeries.tsx"],
          "hooks/cartesian/useCartesianChartOrchestrator.ts",
          ...["ChartDimensions", "StackedData", "XBandScale", "XScale", "YScale"].map(
            (name) => `hooks/cartesian/use${name}.ts`,
          ),
          ...["hooks/core/useChartData.ts", "hooks/core/useTooltipPayload.ts"],
          ...["ClipDefs.tsx", "Grid.tsx", "LineDotCrosshair.tsx", "seriesGeometry.ts"].map(
            (name) => `shared/cartesian/${name}`,
          ),
          "shared/cartesian/layouts/CartesianChartLayout.tsx",
          ...["chartValue", "dataUtils", "paletteUtils", "stackGroups", "yDomain"].map(
            (name) => `utils/${name}.ts`,
          ),
        ],
        axes: [
          ...["AutoAngleCalculation", "MaxLabelWidth", "XAxisHeight", "XAxisLabelLayout"].map(
            (name) => `hooks/cartesian/use${name}.ts`,
          ),
          "hooks/cartesian/useYAxisWidth.ts",
          ...["CartesianXAxis", "CondensedXAxis", "NumericXAxis", "XAxis", "YAxis"].map(
            (name) => `shared/cartesian/axes/${name}.tsx`,
          ),
          "utils/xAxisLabelLayout.ts",
        ],
        PieChart: [
          "hooks/core/useCategoricalChartData.ts",
          "hooks/polar/useCategoricalChartOrchestrator.ts",
          "utils/polarUtils.ts",
        ],
        ScatterChart: [
          "ScatterChart/parts/ScatterDots.tsx",
          "ScatterChart/utils/scatterChartUtils.ts",
          "hooks/cartesian/useScatterChartOrchestrator.ts",
        ],
        Legend: ["shared/core/DefaultLegend/hooks/useDefaultLegend.ts"],
        StackedLegend: ["shared/core/StackedLegend/stackedLegendLayout.ts"],
        measure: ["hooks/core/useCanvasContextForLabelSize.ts"],
      }).flatMap(([name, files]) =>
        files.map((file) => [
          `components/Charts/${file}`,
          `components/Chart/${name}.${name === "measure" ? "ts" : "tsx"}`,
        ]),
      ),
    ),
    "components/CheckBoxItem/CheckBoxItem.tsx": "components/Checkbox/Checkbox.tsx",
    "components/DatePicker/helpers/components/DatePickerRenderer.tsx":
      "components/DatePicker/Calendar.tsx",
    "components/DatePicker/helpers/components/FloatingDatePickerRenderer.tsx":
      "components/DatePicker/DatePicker.tsx",
    "components/OptionCards/OptionCards.tsx": "components/RadioGroup/RadioGroup.tsx",
    "components/RadioGroup/RadioGroup.tsx": "components/RadioGroup/RadioGroup.tsx",
    "components/RadioItem/RadioItem.tsx": "components/RadioGroup/RadioGroup.tsx",
    "components/Select/Select.tsx": "components/Select/Select.tsx",
    "components/_shared/cards/smallCardBlockUtils.ts": "components/RadioGroup/RadioGroup.tsx",
    "components/IconButton/IconButton.tsx": "components/IconButton/base.tsx",
    "components/Input/Input.tsx": "lib/Input/index.tsx",
    "components/Label/Label.tsx": "components/Label/Label.tsx",
    "components/Separator/Separator.tsx": "components/Divider/Divider.tsx",
    "components/Tag/Tag.tsx": "components/Badge/Badge.tsx",
    "components/TextArea/TextArea.tsx": "lib/TextArea/index.tsx",
    "components/Table/Table.tsx": "components/DataTable.tsx",
    "components/ThemeProvider/ThemeProvider.tsx": "components/ThemeProvider/ThemeProvider.tsx",
    "components/_shared/icons/IconWrapper.tsx": "components/Icon/LucideIcon.tsx",
    "components/_shared/icons/dynamicIconImports.ts": "common/react-components/icons.ts",
  },
};

const target = (origin, path) =>
  join(common, origin === "components" ? "react-components" : "", path);

/** React's import lines, for a file without React. */
function rewrite(origin, path, text) {
  const inside = posix.join(origin === "components" ? "react-components" : "", path);
  const to = (file) => {
    const link = posix.relative(posix.dirname(inside), file);
    return link.startsWith(".") ? link : `./${link}`;
  };
  return (
    text
      .replace('from "@openuidev/react-components"', `from "${to("react-components")}"`)
      .replace(
        'import type { CSSProperties } from "react"',
        `import type { CSSProperties } from "${to("css")}"`,
      )
      .replace('from "@openuidev/react-lang"', 'from "@openuidev/vue-lang"')
      // Option lists have a file of their own: controls.ts holds the hooks.
      .replace('from "../controls"', 'from "../options"')
  );
}

const write = process.argv.includes("--write");
const behind = [];
for (const [origin, paths] of Object.entries(COPIED))
  for (const path of paths) {
    const text = rewrite(origin, path, readFileSync(join(SOURCES[origin], path), "utf8"));
    const file = target(origin, path);
    const options = await prettier.resolveConfig(file);
    const wanted = await prettier.format(text, { ...options, filepath: file });
    if (/from "(react|react-dom|@openuidev\/react-[a-z]+)"/.test(wanted))
      throw new Error(`${path} imports React`);
    if (existsSync(file) && readFileSync(file, "utf8") === wanted) continue;
    behind.push(`copied  ${path}`);
    if (!write) continue;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, wanted);
  }

const hashes = {};
for (const [origin, files] of Object.entries(PORTED))
  for (const [path, vue] of Object.entries(files)) {
    const name = `${origin === "library" ? "intelligent-ui" : "react-components"}/src/${path}`;
    if (!existsSync(join(here, "../src", vue))) behind.push(`missing ${vue}, for ${name}`);
    hashes[name] = createHash("sha256")
      .update(readFileSync(join(SOURCES[origin], path)))
      .digest("hex")
      .slice(0, 16);
  }
const record = join(here, "ported.json");
const known = existsSync(record) ? JSON.parse(readFileSync(record, "utf8")) : {};
for (const [name, hash] of Object.entries(hashes))
  if (known[name] !== hash) behind.push(`ported  ${name}`);
if (write) writeFileSync(record, `${JSON.stringify(hashes, null, 2)}\n`);

for (const line of behind) console.info(line);
const copies = Object.values(COPIED).flat().length;
console.info(
  `${copies} copied and ${Object.keys(hashes).length} ported files, ${behind.length} ${write ? "updated" : "behind"}`,
);
if (behind.length && !write) process.exitCode = 1;
