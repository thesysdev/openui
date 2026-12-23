/**
 * The programs drawn with both frameworks, besides OpenUI's own examples: every allowed value of
 * every property, each optional property left out, null, the wrong type, and hostile text. OpenUI's
 * examples use 195 of the library's 218 properties, so they cannot stand alone.
 */

/** A good value for each argument, by component and property. */
const SAMPLES = {
  "Col.children": '[Text("One"), Text("Two")]',
  "Row.children": '[Text("One"), Text("Two")]',
  "Grid.children": '[Text("One"), Text("Two")]',
  "Carousel.children": '[Text("One"), Text("Two"), Text("Three")]',
  "Title.text": '"Packing list"',
  "Text.text": '"A **short** walk"',
  "Text.maxLines": "2",
  "Link.text": '"Trail map"',
  "Link.url": '"https://example.com/map"',
  "List.items": '["Tent", ListItem("Stove", "With gas")]',
  "Markdown.text": '"## Plan\\n\\n- Walk\\n- Rest"',
  "Code.code": '"let a = 1;"',
  "Code.language": '"js"',
  "Math.tex": '"a^2 + b^2"',
  "Button.label": '"Next"',
  "Button.action": "@Set($n, $n + 1)",
  "Button.icon": '"plus"',
  "IconButton.icon": '"plus"',
  "Pressable.children": '[Text("Tap")]',
  "Input.value": "$text",
  "TextArea.value": "$text",
  "Select.value": "$pick",
  "Select.options": '["Tea", {value: "coffee", label: "Coffee"}]',
  "SegmentedControl.value": "$pick",
  "SegmentedControl.options": '["Tea", {value: "coffee", label: "Coffee"}]',
  "RadioGroup.value": "$pick",
  "RadioGroup.options": '["Tea", {value: "coffee", label: "Coffee", description: "With **milk**"}]',
  "Slider.value": "$n",
  "Slider.min": "0",
  "Slider.max": "10",
  "Slider.step": "2",
  "Slider.unit": '"km"',
  "Slider.marks": '[{value: 0, label: "Near"}, {value: 10, label: "Far"}]',
  "Checkbox.checked": "$on",
  "DatePicker.value": "$day",
  "DatePicker.min": '"2026-03-01"',
  "DatePicker.max": '"2026-03-31"',
  "Timer.seconds": "$n",
  "Image.src": '"https://example.com/lake.jpg"',
  "Image.aspectRatio": "1.5",
  "Icon.name": '"map-pin"',
  "Table.columns": '["Day", "Distance (km)"]',
  "Table.rows": '[["Monday", 12.5], ["Tuesday", 1250]]',
  "Chart.type": '"bar"',
  "Chart.data": '[{day: "Mon", km: 12}, {day: "Tue", km: 9}]',
  "Chart.x": '"day"',
  "Chart.series": '["km"]',
  "Chart.height": "160",
  "YouTube.video": '"https://www.youtube.com/watch?v=M7lc1UVf-VE"',
  "Flashcard.front": '"2 + 2"',
  "Flashcard.back": '"4"',
  "Celebration.when": "true",
  "Svg.children": '[Rect(10, 10, 40, 20), Circle(70, 20, 8, "chart1")]',
  "Svg.viewBox": '"0 0 100 40"',
  "Svg.label": '"A box and a dot"',
  "G.children": "[Rect(10, 10, 40, 20)]",
  "G.transform": '"rotate(10 30 20)"',
  "Path.d": '"M10 20 L40 5 L70 20 Z"',
  "Polyline.points": '"5,30 20,10 40,25"',
  "Polygon.points": '"5,30 20,10 40,25"',
  "SvgText.text": '"Door"',
  "HtmlView.html": '"<p>Hello</p>"',
  "HtmlView.data": "{level: $n}",
};
const NUMBERS = { cx: 50, cy: 20, r: 10, rx: 12, ry: 6, x: 10, y: 20, width: 40, height: 20 };
Object.assign(NUMBERS, { x1: 5, y1: 5, x2: 60, y2: 30, strokeWidth: 3, opacity: 0.5, size: 14 });

const SHAPES = ["Circle", "Ellipse", "Rect", "Line", "Path", "Polyline", "Polygon", "SvgText", "G"];
const TOKENS = [
  ...["ink", "muted", "faint", "canvas", "surface", "surface-strong", "border", "info", "success"],
  ...["warning", "danger", "purple", "pink"],
  ...["chart1", "chart2", "chart3", "chart4", "chart5", "chart6"],
];
const CSS_COLORS = ["#0a7", " #00aa77 ", "rgb(10, 120, 90)", "rebeccapurple", "transparent"];
/** Color values that try to load something, run something or leave their attribute. */
export const HOSTILE_COLORS = [
  "url(https://example.com/x.svg)",
  "URL ( 'https://example.com/x' )",
  "url(#paint)",
  "javascript:alert(1)",
  "red; background: url(https://example.com/x)",
  "red}body{display:none",
  "var(--secret)",
  "expression(alert(1))",
  "image-set('https://example.com/x' 1x)",
  'red" onload="alert(1)',
  "<script>alert(1)</script>",
  "\\75rl(https://example.com/x)",
];
// Every shade on one text, one icon, one fill, one stroke and one background; a few elsewhere.
const ALL_COLORS = ["Text.color", "Icon.color", "Rect.fill", "Rect.stroke", "SvgText.fill"];
ALL_COLORS.push("Box.background");

const HOSTILE_TEXT = [
  "<img src=x onerror=alert(1)>",
  "javascript:alert(1)",
  '"><script>alert(1)</script>',
  "url(https://example.com/x)",
];
const HOSTILE = {
  "Svg.viewBox": [
    "0 0 100",
    "0 0 100 40 url(x)",
    "0 0 0 0",
    "0 0 -5 5",
    "NaN 0 10 10",
    "0,0,60,30",
  ],
  "Svg.width": ["100%;background:url(x)", "calc(1px + 2px)", "50%", "120", "10em", "auto", "-4px"],
  "Path.d": [
    "M10 20 L40",
    "M0 0 A 18 18 0 0 1 24",
    "M0 0 A 18 18 0 01 24 30",
    "M0 0 L1.",
    "M0 0 L2e",
    "M0 0 url(#x)",
    "M0 0 L10 10<script>",
    "",
    "  ",
    "10 20",
  ],
  "Polygon.points": ["0,0 10,5 url(x)", "0,0 10", "", "0,0 1e3,5 -4,.5"],
  "Polyline.points": ["0,0 10,5 javascript:1", "0,0 10,5 20,0"],
  "G.transform": [
    "rotate( 90 80)",
    "rotate(45)",
    "rotate(45, 10, 10)",
    "translate(1e400)",
    "translate(5) scale(2)",
    "scale(2) url(x)",
    "matrix(1 0 0 1 0 0)",
    "matrix(1 0 0 1 0)",
    "spin(4)",
    "constructor(1)",
    " translate(4 4) ",
    "translate(4 4);fill:url(x)",
    "",
  ],
  "Link.url": [
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/relative",
    "//example.com",
    "mailto:a@example.com",
    "https://example.com/a b?q=\"'<>",
    " http://example.com ",
  ],
  "Link.text": ["", "Open →", "Go -> ", "2026", "[x](javascript:alert(1))"],
  "Icon.name": [
    "MapPin",
    "map_pin",
    "map pin",
    "alarm-check",
    "pin-map",
    "circle-nonsense",
    "../x",
  ],
  "Math.tex": [
    "\\\\frac{a}{b}",
    "\\\\frac{a",
    "\\\\href{javascript:alert(1)}{x}",
    "\\\\includegraphics{https://example.com/x}",
    "\\\\htmlClass{x}{y}",
    "\\frac{1}{2} \\times 3",
    "<img src=x onerror=alert(1)>",
  ],
  "Slider.unit": ["$", "%", "€", " kg"],
  "Text.text": [
    "2026",
    "[12](https://example.com)",
    "$x^2$",
    "a $x^2$ b",
    "مرحبا",
    "**12**",
    "`x`",
  ],
};
const LONG = {
  "Path.d": `M0 0 L${"1 1 ".repeat(5000)}`,
  "Polygon.points": "1,1 ".repeat(5001),
  "Svg.viewBox": `0 0 10 1${"0".repeat(20000)}`,
};

const text = (value) => JSON.stringify(value).replace(/\\\\\\\\/g, "\\\\");

/** What to try for a property, as [name, argument] pairs. */
function values(key, property, schema) {
  const [component] = key.split(".");
  const ref = schema.$ref?.split("/").at(-1);
  const named = (list) => list.map((value) => [value, text(value)]);
  if (ref === "Color")
    return named(
      ALL_COLORS.includes(key)
        ? [...TOKENS, ...CSS_COLORS, ...HOSTILE_COLORS, "", "chart7", "constructor"]
        : ["chart2", "info", "#0a7", HOSTILE_COLORS[0], HOSTILE_COLORS[4]],
    ).concat([["number", "5"]]);
  if (ref === "ActionExpression")
    return [
      ["set", "@Set($n, $n + 1)"],
      ["assistant", '@ToAssistant("Plan it")'],
      ["url", '@OpenUrl("https://example.com")'],
      ["text", '"go"'],
      ["number", "3"],
    ];
  if (ref === "Rules")
    return [
      ["required", "{required: true}"],
      ["text", '"required"'],
    ];
  if (ref === "Radius")
    return [...named(["sm", "md", "lg", "xl", "full", "huge", "50%"]), ["number", "9"]];
  if (ref === "Length")
    return [...named(["50%", "120", "wide"]), ["number", "90"], ["minus", "-9"]];
  if (schema.enum) return [...named([...schema.enum, "nonsense", ""]), ["number", "3"]];
  if (schema.type === "boolean")
    return [
      ["true", "true"],
      ["false", "false"],
      ["word", '"yes"'],
      ["zero", "0"],
      ["one", "1"],
    ];
  if (schema.type === "number")
    return [
      ["zero", "0"],
      ["minus", "-3"],
      ["fraction", "2.4"],
      ["large", "123456.789"],
      ["overflow", "1e999"],
      ["digits", '"7"'],
      ["word", '"many"'],
      ["true", "true"],
      ["list", "[4]"],
    ];
  if (schema.type === "array")
    return [
      ["empty", "[]"],
      ["word", '"Just text"'],
      ["number", "7"],
      ["object", "{a: 1}"],
      ...(SHAPES.includes(component) || component === "Svg"
        ? [
            ["mixed", '[null, "loose", Rect(1, 1, 5, 5), Text("Below"), [Circle(9, 9, 3)]]'],
            ["looped", '@Each([1, 2, 3], "i", Circle(i * 20, 10, i))'],
          ]
        : [
            ["mixed", '[null, "loose", 12, Text("Kept"), [Text("Nested")]]'],
            ["looped", '@Each([1, 2, 3], "i", Text("Item " + i))'],
          ]),
    ];
  if (property === "marks") return [];
  // Text, or text or a number, or text or components.
  return [
    ...named(["Plain words", "", "  ", ...HOSTILE_TEXT]),
    ["number", "1234.5"],
    ["true", "true"],
    ["object", "{a: 1}"],
    ["list", '["a", Icon("star", "sm"), " b"]'],
  ];
}

const EXTRA = {
  "Slider.marks": [
    ["unsorted", '[{value: 9, label: "b"}, {value: 1, label: "a"}, {value: 5, label: "mid"}]'],
    ["outside", '[{value: -4, label: "low"}, {value: 5, label: "in"}, {value: 40, label: "high"}]'],
    ["same value", '[{value: 5, label: "a"}, {value: 5, label: "b"}]'],
    ["loose", '[null, {value: "5", label: "text"}, {label: "none"}, {value: 3}]'],
  ],
  "Table.rows": [
    ["money", '[["Tea", "$1.2k"], ["Bread", "n/a"], ["Jam", "45%"]]'],
    [
      "parts",
      '[[Text("Tea"), Icon("star", "sm")], ["**Jam**", "https://example.com/a/very/long/path"]]',
    ],
    ["short", '[["Only one"], [], "not a row", ["a", 2, "extra"]]'],
    ["blank", '[["a", null], ["b", ""], ["c", 3]]'],
  ],
  "Table.columns": [["numbers", "[1, null, true]"]],
  "Code.code": [["lines", '"a <b> & c\\n  d\\n"']],
  "Markdown.text": [
    ["math", '"Area $x^2$ and $$y$$"'],
    ["table", '"| a | b |\\n|---|---|\\n| 1 | **2** |"'],
    ["code", '"```js\\nlet a = 1;\\n```"'],
    ["tasks", '"- [ ] Tent\\n- [x] Stove\\n  - Gas"'],
  ],
  "Text.text": [
    [
      "parts",
      '[Icon("clock", "sm"), " 25 min ", Math("x^2", true), " ", Link("map", "https://example.com")]',
    ],
    ["parts without letters", '["12", " - ", "14"]'],
    ["one part", '["only"]'],
    ["nested parts", '[["a", ["b"]], Text("c")]'],
  ],
};

const STATE = '$n = 4\n$text = "Ada"\n$pick = "Tea"\n$on = true\n$day = "2026-03-09"';

const place = (component, call) =>
  component === "ListItem"
    ? `Col([List([${call}])])`
    : SHAPES.includes(component)
      ? `Svg([${call}], "0 0 100 40", "Drawing")`
      : component === "Col"
        ? call
        : `Col([${call}])`;

/** Values that make the React library loop forever, so nothing can be recorded for them. */
const HANGS = ["Chart: height overflow"];

/** Programs for one component, from its JSON schema. */
export function programsFor(component, schema) {
  const properties = Object.entries(schema.properties ?? {});
  const required = new Set(schema.required ?? []);
  const sample = ([property, type]) =>
    SAMPLES[`${component}.${property}`] ??
    (type.enum
      ? text(type.enum[0])
      : type.$ref?.endsWith("/Color")
        ? '"chart2"'
        : type.$ref?.endsWith("/Radius")
          ? '"md"'
          : type.$ref?.endsWith("/Length")
            ? "120"
            : type.$ref?.endsWith("/Rules")
              ? "{required: true}"
              : type.$ref?.endsWith("/ActionExpression")
                ? "@Set($n, $n + 1)"
                : type.type === "number"
                  ? String(NUMBERS[property] ?? 2)
                  : type.type === "boolean"
                    ? "true"
                    : type.type === "array"
                      ? '[Text("Inside")]'
                      : text(property[0].toUpperCase() + property.slice(1)));
  const out = [];
  const seen = new Set();
  const add = (name, args, raw) => {
    const call = raw ?? `${component}(${args.join(", ")})`;
    const source = `root = ${place(component, call)}\n${STATE}`;
    if (seen.has(source) || HANGS.includes(`${component}: ${name}`)) return;
    seen.add(source);
    out.push({ name: `${component}: ${name}`, component, source });
  };
  const full = properties.map(sample);
  // The fewest arguments, then one more at a time.
  const least = properties.reduce((n, [property], i) => (required.has(property) ? i + 1 : n), 0);
  for (let n = 0; n <= properties.length; n++)
    if (n >= least || n === 0) add(`first ${n}`, full.slice(0, n));
  // The other arguments left out, so nothing hides what one value does.
  const alone = properties.map((property, i) => (required.has(property[0]) ? full[i] : "null"));
  properties.forEach(([property, type], at) => {
    const key = `${component}.${property}`;
    const list = [
      ["null", "null"],
      ...values(key, property, type),
      ...(HOSTILE[key] ?? []).map((value) => [value, text(value)]),
      ...(EXTRA[key] ?? []),
      ...(LONG[key] ? [["too long", text(LONG[key])]] : []),
    ];
    for (const [name, argument] of list)
      add(`${property} ${name}`, alone.slice(0, at).concat(argument, alone.slice(at + 1)));
  });
  if (SHAPES.includes(component)) {
    const call = `${component}(${full.join(", ")})`;
    add("outside a drawing", [], `${component}(${full.join(", ")})`);
    out.at(-1).source = `root = Col([${call}])\n${STATE}`;
  }
  return out;
}

/** Two components OpenUI's Swift and Kotlin examples leave out. */
export const EXTRA_EXAMPLES = [
  {
    name: "YouTube-1",
    source:
      'root = Col([Text("How to tie a bowline:"), YouTube("https://www.youtube.com/watch?v=M7lc1UVf-VE", "Tying a bowline")], 3)',
  },
  {
    name: "HtmlView-1",
    source:
      'root = Col([Slider($level, 0, 10, 1, "Level"), HtmlView("<p id=out>0</p><script>addEventListener(\'message\', (e) => { out.textContent = e.data.level; });</script>", 80, "A level", {level: $level})])\n$level = 3',
  },
];

/** What a user does, step by step. */
export const INTERACTIONS = [
  {
    name: "A slider changes the text that reads it",
    source:
      'root = Col([Slider($tip, 0, 25, 5, "Tip", "%"), Text("Total: " + @Format(40 * (1 + $tip / 100), "currency", 2, "USD"))])\n$tip = 15',
    steps: [
      { on: "input", input: "20" },
      { on: "input", input: "0" },
    ],
  },
  {
    name: "A slider moves a drawing, and a second slider follows",
    source:
      'root = Col([Slider($r, 1, 20, 1, "Radius"), Slider($r, 0, 40), Svg([Circle(30, 30, $r), Line(0, $r, 60, $r)], "0 0 60 60", "Dot")])\n$r = 5',
    steps: [
      { on: "input", input: "12" },
      { on: "div > div:nth-child(2) > input", input: "40" },
    ],
  },
  {
    name: "Sliders without a variable keep their own values and names",
    source:
      'root = Col([Slider(3, 0, 10, 1, "Size"), Slider(4, 0, 10, 1, "Size"), Slider(null, 2, 10), third])\nthird = Slider(5, 0, 10, 1, "Named")',
    steps: [
      { on: "div > div:nth-child(1) > input", input: "6" },
      { on: "div > div:nth-child(2) > input", input: "7" },
      { on: "div > div:nth-child(3) > input", input: "8" },
      { on: "div > div:nth-child(4) > input", input: "9" },
    ],
  },
  {
    name: "A counter",
    source:
      'root = Col([Button("Add", @Set($n, $n + 1)), Button("Reset", @Set($n, 0), "outline", null, null, null, $n == 0), Text("Count: " + $n)])\n$n = 0',
    steps: [
      { on: "button", click: true },
      { on: "button", click: true },
      { on: "button:nth-of-type(2)", click: true },
      { on: "button:nth-of-type(2)", click: true },
    ],
  },
  {
    name: "A second click on a send is ignored, until something changes or a second passes",
    source:
      'root = Col([Slider($n, 0, 9, 1, "Days"), Button("Send", @ToAssistant("Plan " + $n + " days"))])\n$n = 3',
    steps: [
      { on: "button", click: true },
      { on: "button", click: true },
      { on: "input", input: "5" },
      { on: "button", click: true },
      { wait: 1500 },
      { on: "button", click: true },
    ],
  },
  {
    name: "The same send again after an unnamed field changed",
    source: 'root = Col([Slider(3, 0, 9, 1, "Days"), Button("Send")])',
    steps: [
      { on: "button", click: true },
      { on: "button", click: true },
      { on: "input", input: "5" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A button with no action sends its label; a link is handed to the app",
    source:
      'root = Col([Button("Another idea"), Button("Open", @OpenUrl("https://example.com/map")), Button("Off", @ToAssistant("x"), null, null, null, null, true)])',
    steps: [
      { on: "button:nth-of-type(1)", click: true },
      { on: "button:nth-of-type(2)", click: true },
      { on: "button:nth-of-type(3)", click: true },
    ],
  },
  {
    name: "Steps run in order, and a send after a change sends the new value",
    source:
      'root = Col([Button("Go", Action([@Set($n, $n + 1), @ToAssistant("Now " + $n), @Set($n, 0)])), Text("n " + $n)])\n$n = 1',
    steps: [{ on: "button", click: true }, { wait: 1500 }, { on: "button", click: true }],
  },
  {
    name: "Buttons in a loop",
    source:
      'root = Col([Col(@Each(["Tea", "Jam"], "x", Button(x, @Set($pick, x), $pick == x ? "solid" : "outline"))), Text("Picked " + $pick)])\n$pick = "Tea"',
    steps: [{ on: "button:nth-of-type(2)", click: true }],
  },
  {
    name: "Copying code",
    source: 'root = Col([Code("let a = 1;", "js")])',
    steps: [{ on: "button", click: true }],
  },
  {
    name: "Copying code where the browser refuses",
    clipboard: false,
    source: 'root = Col([Code("let a = 1;")])',
    steps: [{ on: "button", click: true }],
  },
  {
    name: "A Popover opens, takes the focus, and gives it back",
    source:
      'root = Col([Text("Tides"), Popover("Why?", [Text("The moon pulls."), Link("More", "https://example.com/tides"), Button("Got it", @Set($seen, true))]), Text("seen " + $seen)])\n$seen = false',
    steps: [
      { on: "[aria-haspopup]", click: true },
      { on: "button", in: "panel", click: true },
      { on: "[role=dialog]", in: "panel", key: "Escape" },
      { on: "[aria-haspopup]", click: true },
      { on: "a", in: "panel", focus: true },
      { on: "a", in: "panel", key: "Tab" },
      { on: "a", in: "panel", key: "Tab", shift: true },
      { on: "[aria-haspopup]", click: true },
      { on: "[role=dialog]", in: "panel", key: "Tab" },
      { on: "[role=dialog]", in: "panel", key: "Tab", shift: true },
      { on: "[aria-haspopup]", click: true },
      { on: "button", in: "panel", focus: true },
      { on: "button", in: "panel", key: "Tab" },
      { on: "[aria-haspopup]", click: true },
      { on: "[aria-haspopup]", click: true },
    ],
  },
  {
    name: "A Popover with nothing to tab to",
    layout: true,
    source: 'root = Col([Popover("Why?", "The **moon** pulls."), Popover("How?", "Slowly.")])',
    steps: [
      { on: "[aria-haspopup]", click: true },
      { on: "[role=dialog]", in: "panel", key: "Tab" },
      { on: "[aria-haspopup]", click: true },
      { on: "[aria-haspopup]", at: 1, press: true },
      { on: "[aria-haspopup]", at: 1, click: true },
      { on: "[role=dialog]", in: "panel", press: true },
      { on: "[role=dialog]", in: "panel", key: "a" },
      { on: "div", press: true },
    ],
  },
  {
    name: "Moving on to something else on the page closes a Popover",
    source: 'root = Col([Popover("Why?", [Button("In")]), Button("Out")])',
    steps: [
      { on: "[aria-haspopup]", click: true },
      { on: "button", in: "panel", focus: true },
      { on: "button", at: 1, focus: true },
    ],
  },
  {
    name: "What opens a Popover is only ever text or an icon",
    source:
      'root = Col([Popover([Icon("info", "sm")], "a"), Popover([Row([Button("Go"), Link("Read", "https://example.com"), IconButton("star", @Set($n, 1)), Pressable([Text("Tile")], @Set($n, 2)), Input("", "Name"), Popover("in", "x")])], "b")])\n$n = 0',
    steps: [
      { on: "[aria-haspopup]", click: true },
      { on: "[aria-haspopup]", at: 1, click: true },
    ],
  },
  {
    name: "A Carousel's arrows",
    layout: true,
    source: 'root = Carousel([Text("One"), Text("Two"), Text("Three"), Text("Four")], 200, 0)',
    steps: [
      { on: "[aria-label=Next]", click: true },
      { on: "[aria-label=Next]", click: true },
      { on: "[aria-label=Next]", click: true },
      { on: "[aria-label=Previous]", click: true },
    ],
  },
  {
    name: "A Carousel that everything fits in has none",
    layout: true,
    source: 'root = Carousel([Text("One"), Text("Two")], 100)',
    steps: [],
  },
  {
    name: "An IconButton needs an action",
    source:
      'root = Col([IconButton("plus", @Set($n, $n + 1), "Add"), IconButton("minus", @ToAssistant("Fewer than " + $n)), IconButton("x"), Text("n " + $n)])\n$n = 0',
    steps: [
      { on: "button", click: true },
      { on: "button", at: 1, click: true },
      { on: "button", at: 2, click: true },
    ],
  },
  {
    name: "A Pressable, by mouse and by keyboard, and a control inside it",
    source:
      'root = Col([Pressable([Text("Oak"), Button("More", @Set($n, $n + 10))], @Set($pick, "oak"), $pick == "oak", 3, "blue"), Pressable([Text("Elm   tree")], @ToAssistant("Elm"), $pick == "elm"), Pressable([Text("Ash")]), Text($pick + " " + $n)])\n$pick = "elm"\n$n = 0',
    steps: [
      { on: "[role=button]", click: true },
      { on: "[role=button] button", click: true },
      { on: "[role=button] button", key: "Enter" },
      { on: "[role=button]", at: 1, key: "Enter" },
      { wait: 1500 },
      { on: "[role=button]", at: 1, key: " " },
      { on: "[role=button]", at: 1, key: "a" },
      { on: "[role=button]", at: 2, click: true },
    ],
  },
  {
    name: "A number field keeps what is typed until it is a number",
    source:
      'root = Col([Input($n, "Weight", "number"), Button("Reset", @Set($n, 5)), Text(@Format($n * 2)), Text($n == null ? "empty" : "filled")])\n$n = 3',
    steps: [
      { on: "input", focus: true },
      ...["", "-", "-1", "-1.", "-1.50", "1e", "1e3", "1,200", "1,20", "0x40", "abc"].map(
        (input) => ({ on: "input", input }),
      ),
      { on: "button", focus: true },
      { on: "button", click: true },
      { on: "input", focus: true },
      { on: "input", input: "007" },
      { on: "button", focus: true },
      { on: "input", input: "5.0" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A text field and a text area that share a variable",
    source:
      'root = Col([Input($t, "Title"), TextArea($t, "Notes", "Anything", 4), Input(null, null, "text", "Search"), TextArea("", null, "More"), Text("Says " + $t)])\n$t = "a"',
    steps: [
      { on: "input", input: "ab" },
      { on: "textarea", input: "abc\nd" },
      { on: "input", at: 1, input: "x" },
      { on: "textarea", at: 1, input: "y" },
    ],
  },
  {
    name: "How a field in a Form looks while a rule fails",
    source:
      'root = Form([Input("", "Name", "text", "Ada", {required: true}), TextArea("", "Why", null, 2, {minLength: 5}), Input("", null, "number", "Age", {min: 3}), Button("Send")])',
    steps: [
      { on: "button", click: true },
      { on: "input", input: "Grace" },
      { on: "textarea", input: "Tea" },
      { on: "input", at: 1, input: "2" },
      { on: "button", click: true },
      { on: "input", at: 1, input: "four" },
      { on: "button", click: true },
      { on: "input", at: 1, input: "4" },
      { on: "textarea", input: "For the tea" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A Checkbox, struck through, with a rule",
    source:
      'root = Form([Checkbox($a, "Pack a coat", true), Checkbox($b, "I agree", null, {required: true}), Checkbox(null, "News"), Button("Send"), Text($a ? "Packed" : "Not yet")])\n$a = false\n$b = false',
    steps: [
      { on: "[role=checkbox]", click: true },
      { on: "[role=checkbox]", click: true },
      { on: ".openui-check-box-item-label", click: true },
      { on: "button.openui-button", click: true },
      { on: "[role=checkbox]", at: 1, click: true },
      { on: "[role=checkbox]", at: 2, click: true },
      { on: "button.openui-button", click: true },
      { on: "[role=checkbox]", at: 1, click: true },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "A RadioGroup as a list, by mouse and by keyboard",
    source:
      'root = Form([RadioGroup($room, ["Single", {value: "2", label: "Double", description: "Two beds"}, "Suite"], "Room", "list", {required: true}), Button("Book"), Text("Room: " + $room)])\n$room = ""',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "[role=radio]", at: 1, click: true },
      { on: "[role=radio]", at: 1, focus: true },
      { on: ":focus", key: "ArrowDown" },
      { on: ":focus", key: "ArrowDown" },
      { on: ":focus", key: "ArrowUp" },
      { on: ".openui-radio-item-label", at: 1, click: true },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "A RadioGroup as cards",
    source:
      'root = Form([RadioGroup($plan, [{value: "a", label: "Basic", description: "One **seat**"}, {value: "b", label: "Team"}, {value: "c", label: "Firm"}, {value: "d", label: "Group"}, {value: "", label: "None"}, {value: "e", label: "Other"}], "Plan", "cards", {required: true}), Button("Next"), Text("Plan: " + $plan)])',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "[role=radio]", at: 1, click: true },
      { on: "[role=radio]", at: 1, focus: true },
      { on: ":focus", key: "ArrowRight" },
      { on: ":focus", key: "End" },
      { on: ":focus", key: "ArrowDown" },
      { on: ":focus", key: "ArrowLeft" },
      { on: ":focus", key: "Home" },
      { on: ":focus", key: "a" },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "Cards in rows",
    source:
      'root = Col([RadioGroup("1", ["1"], "One", "cards"), RadioGroup("2", ["1", "2"], "Two", "cards"), RadioGroup("9", ["1", "2", "3"], "Three", "cards"), RadioGroup("1", ["1", "2", "3", "4", "5"], "Five", "cards"), RadioGroup("1", ["1", "2", "3", "4", "5", "6", "7"], "Seven", "cards"), RadioGroup("8", ["1", "2", "3", "4", "5", "6", "7", "8"], "Eight", "cards"), RadioGroup("1", [], "None", "cards")])',
    steps: [],
  },
  {
    name: "A RadioGroup as pills",
    source:
      'root = Form([RadioGroup($pace, ["Slow", {value: "2", label: "Fast", description: "Busy days"}], "Pace", "pills", {required: true}), RadioGroup(null, ["Slow", "Fast"], "Second", "pills"), Button("Next"), Text("Pace: " + $pace)])',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "input", at: 1, click: true },
      { on: "input", at: 2, click: true },
      { on: "input", at: 0, click: true },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "A RadioGroup whose chosen option goes away",
    source:
      'root = Form([RadioGroup($room, $big ? ["Double", "Suite"] : ["Double", "Suite", "Single"], "Room", null, {required: true}), Button("Bigger", @Set($big, true)), Button("Book")])\n$room = "Single"\n$big = false',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "button.openui-button", at: 1, click: true },
      { on: "[role=radio]", at: 1, click: true },
      { on: "button.openui-button", at: 1, click: true },
    ],
  },
  {
    name: "A SegmentedControl, by mouse and by keyboard, with an action",
    source:
      'root = Col([SegmentedControl($view, ["Day", "Week", {value: "m", label: "Month"}], null, @Set($n, $n + 1), "View"), SegmentedControl("x", ["A", "B"], true, @ToAssistant("Show B")), Text($view + " " + $n)])\n$view = "Day"\n$n = 0',
    steps: [
      { on: "[role=radio]", at: 1, click: true },
      { on: "[role=radio]", at: 1, click: true },
      { on: "[role=radio]", at: 1, focus: true },
      { on: ":focus", key: "ArrowRight" },
      { on: ":focus", key: "ArrowRight" },
      { on: ":focus", key: "ArrowLeft" },
      { on: "[role=radio]", at: 4, click: true },
      { on: "[role=radio]", at: 3, click: true },
    ],
  },
  {
    name: "A SegmentedControl that is wider than its place",
    layout: true,
    source:
      'root = Col([SegmentedControl($day, ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]), Button("Last", @Set($day, "Sunday")), Button("First", @Set($day, "Monday")), Button("Middle", @Set($day, "Thursday"))])\n$day = "Friday"',
    steps: [
      { on: ".openui-intelligent-segmented-control", scroll: 0 },
      { on: "button.openui-intelligent-button--variant-solid", click: true },
      { on: ".openui-intelligent-segmented-control", scroll: 400 },
      { on: "button.openui-intelligent-button--variant-solid", at: 1, click: true },
      { on: ".openui-intelligent-segmented-control", scroll: 0 },
      { on: "button.openui-intelligent-button--variant-solid", at: 2, click: true },
    ],
  },
  {
    name: "A Timer runs, stops, goes on, and starts again",
    source:
      'root = Col([Timer($left, "Tea"), Text("Left: " + $left), Button("Longer", @Set($left, 3700))])\n$left = 5',
    steps: [
      { on: "button", at: 1, click: true },
      { on: "button", click: true },
      { wait: 2500 },
      { on: "button", click: true },
      { wait: 2500 },
      { on: "button", click: true },
      { wait: 1000 },
      { on: "button", at: 1, click: true },
      { on: "button", click: true },
      { wait: 9000 },
      { on: "button", at: 1, click: true },
      { on: "button", at: 2, click: true },
      { on: "button", click: true },
      { wait: 1000 },
      { on: "button", at: 2, click: true },
      { on: "button", at: 1, click: true },
    ],
  },
  {
    name: "A Timer counts on while it is hidden",
    source:
      'root = Col([$show ? Timer($left, "Tea") : null, Text("Left: " + $left), Button("Switch", @Set($show, !$show))])\n$left = 20\n$show = true',
    steps: [
      { on: "[role=timer] button", click: true },
      { wait: 3000 },
      { on: "button.openui-button", at: 2, click: true },
      { wait: 4000 },
      { on: "button.openui-button", click: true },
      { wait: 2000 },
      { on: "[role=timer] button", click: true },
      { on: "button.openui-button", at: 2, click: true },
      { wait: 5000 },
      { on: "button.openui-button", click: true },
      { on: "[role=timer] button", click: true },
      { on: "button.openui-button", at: 2, click: true },
      { wait: 60000 },
      { on: "button.openui-button", click: true },
      { on: "[role=timer] button", at: 1, click: true },
    ],
  },
  {
    name: "A Timer that was hidden while its value changed, and one without a variable",
    source:
      'root = Col([$show ? Timer($left, "Tea") : null, $show ? Timer(90) : null, Button("Switch", @Set($show, !$show)), Button("Set", @Set($left, 9))])\n$left = 20\n$show = true',
    steps: [
      { on: "[role=timer] button", click: true },
      { on: "[role=timer] button", at: 2, click: true },
      { wait: 3000 },
      { on: "button.openui-button", at: 4, click: true },
      { wait: 2000 },
      { on: "button.openui-button", at: 1, click: true },
      { wait: 2000 },
      { on: "button.openui-button", at: 0, click: true },
      { wait: 2000 },
    ],
  },
  {
    name: "A Select, by keyboard",
    source:
      'root = Col([Select($city, ["Rome", {value: "par", label: "Paris"}, "Oslo", "Porto"], "City"), Text("City: " + $city), Select($city, ["Rome", "Oslo"], null, "Again")])\n$city = "Rome"',
    steps: [
      { on: "[role=combobox]", focus: true },
      { on: ":focus", key: "Enter" },
      { on: ":focus", in: "page", key: "ArrowDown" },
      { on: ":focus", in: "page", key: "Enter" },
      { on: ":focus", key: "ArrowDown" },
      { on: ":focus", in: "page", key: "End" },
      { on: ":focus", in: "page", key: "ArrowUp" },
      { on: ":focus", in: "page", key: "Escape" },
      { on: ":focus", key: "o" },
      { on: "[role=combobox]", at: 1, focus: true },
      { on: ":focus", key: " " },
      { on: ":focus", in: "page", key: "r" },
      { on: ":focus", in: "page", key: "Enter" },
    ],
  },
  {
    name: "A Select, by mouse, with an empty option and a value that is not one",
    source:
      'root = Col([Select($size, [{value: "", label: "Any"}, "S", "M"], "Size"), Select($size, ["S", "L"], "Again", "Pick one"), Text("Size: " + $size)])\n$size = "XL"',
    steps: [
      { on: "[role=combobox]", key: "Enter" },
      { on: "[role=option]", in: "page", click: true },
      { on: "[role=combobox]", key: "Enter" },
      { on: "[role=option]", in: "page", at: 2, click: true },
      { on: "[role=combobox]", at: 1, key: "Enter" },
      { on: "[role=option]", in: "page", at: 0, click: true },
    ],
  },
  {
    name: "A Select with a rule",
    source:
      'root = Form([Select($size, ["S", "M"], "Size", "Pick one", {required: true}), Select(null, ["One", "Two"], null, "How many"), Button("Order")])',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "[role=combobox]", key: "Enter" },
      { on: "[role=option]", in: "page", at: 1, click: true },
      { on: "[role=combobox]", at: 1, key: "Enter" },
      { on: "[role=option]", in: "page", at: 1, click: true },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "A DatePicker, by mouse",
    source:
      'root = Col([DatePicker($day, "Day"), Text("Day: " + $day), DatePicker(null, "Other")])\n$day = "2026-03-09"',
    steps: [
      { on: "[aria-haspopup=dialog]", click: true },
      { on: "[role=grid] button", in: "page", at: 16, click: true },
      { on: "[role=grid] button", in: "page", at: 16, click: true },
      { on: "[aria-haspopup=dialog]", click: true },
      { on: "[aria-haspopup=dialog]", at: 1, click: true },
      { on: "[role=grid] button", in: "page", at: 0, click: true },
      { on: "[aria-haspopup=dialog]", at: 1, click: true },
    ],
  },
  {
    name: "A DatePicker, by keyboard",
    source: 'root = Col([DatePicker($day, "Day"), Text("Day: " + $day)])\n$day = "2028-02-29"',
    steps: [
      { on: "[aria-haspopup=dialog]", focus: true },
      { on: ":focus", key: "Enter" },
      { on: ":focus", in: "page", key: "ArrowRight" },
      { on: ":focus", in: "page", click: true },
      { on: ":focus", in: "page", key: "ArrowDown" },
      { on: ":focus", in: "page", key: "Home" },
      { on: ":focus", in: "page", key: "End" },
      { on: ":focus", in: "page", key: "PageUp" },
      { on: ":focus", in: "page", key: "ArrowUp" },
      { on: ":focus", in: "page", key: "PageDown", shift: true },
      { on: ":focus", in: "page", click: true },
      { on: ":focus", in: "page", key: "Escape" },
      { on: ":focus", key: " " },
    ],
  },
  {
    name: "The month and year menus of a DatePicker",
    source: 'root = Col([DatePicker($day, "Day"), Text("Day: " + $day)])\n$day = "2026-03-31"',
    steps: [
      { on: "[aria-haspopup=dialog]", click: true },
      { on: "[role=combobox]", in: "page", key: "Enter" },
      { on: "[role=option]", in: "page", at: 1, click: true },
      { on: "[role=combobox]", in: "page", at: 1, key: "Enter" },
      { on: ":focus", in: "page", key: "ArrowDown" },
      { on: ":focus", in: "page", key: "Enter" },
      { on: "[role=combobox]", in: "page", at: 1, key: "Enter" },
      { on: ":focus", in: "page", key: "Escape" },
      { on: ":focus", in: "page", key: "Escape" },
    ],
  },
  {
    name: "A DatePicker with limits, a rule, and a value that is no date",
    source:
      'root = Form([DatePicker($from, "From", "2026-10-05", "2026-10-20", {required: true}), DatePicker("2026-02-30", "Until"), Button("Book")])',
    steps: [
      { on: "button.openui-button", click: true },
      { on: "[aria-haspopup=dialog]", click: true },
      { on: "[role=grid] button", in: "page", at: 9, click: true },
      { on: "[role=grid] button", in: "page", at: 1, click: true },
      { on: "[role=grid] button", in: "page", at: 27, click: true },
      { on: "[role=grid] button", in: "page", at: 9, click: true },
      { on: "[aria-haspopup=dialog]", click: true },
      { on: "button.openui-button", click: true },
      { on: "[aria-haspopup=dialog]", at: 1, click: true },
      { on: "[role=grid] button", in: "page", at: 11, click: true },
      { on: "button.openui-button", click: true },
    ],
  },
  {
    name: "A DatePicker in a Popover",
    source:
      'root = Col([Popover("When", [DatePicker($day, "Day")]), Text("Day: " + $day)])\n$day = "2026-03-09"',
    steps: [
      { on: "button", click: true },
      { on: "[aria-haspopup=dialog]", in: "panel", click: true },
      { on: "[role=grid] button", in: "page", at: 16, click: true },
      { on: ":focus", in: "page", key: "Escape" },
      { on: ":focus", in: "page", key: "Escape" },
    ],
  },
];

/**
 * What a form tells the app. Recorded without the page's look: only what is sent, and each field's
 * value and state. `program` shows a new version of the program, as a model's edit does.
 */
export const FORMS = [
  {
    name: "A send carries the fields a user has changed",
    source:
      'root = Form([Input("", "Name"), Input("Oslo", "City"), Slider(3, 0, 9, 1, "Days"), Button("Send")])',
    steps: [
      { on: "button", click: true },
      { on: "input", input: "Ada" },
      { on: "[type=range]", input: "5" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A named form, with a variable",
    source:
      'root = Form("trip", [Input($name, "Name"), Input("", "City"), Button("Send", @ToAssistant("Book for " + $name))])\n$name = "Ada"',
    steps: [
      { on: "input", input: "Grace" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A rule that fails stops the send and marks its field, and an edit clears the mark",
    source:
      'root = Form([Input("", "Name", "text", null, {required: true}), Input("", "Code", "text", null, {minLength: 3}), Button("Send")])',
    steps: [
      { on: "button", click: true },
      { on: "input", input: "Ada" },
      { on: "button", click: true },
      { on: "button", click: true },
    ],
  },
  {
    name: "Leaving a field checks it",
    source:
      'root = Form([Input("", "Name", "text", null, {required: true}), Input("", "City"), Button("Send")])',
    steps: [
      { on: "input", focus: true },
      { on: "button", focus: true },
      { on: "input", input: "Ada" },
      { on: "input", focus: true },
      { on: "button", focus: true },
    ],
  },
  {
    name: "A pattern written as a regex literal, with a flag",
    source:
      'root = Form([Input("", "Code", "text", null, {pattern: "/^ab\\\\d$/i"}), Button("Send")])',
    steps: [
      { on: "input", input: "AB" },
      { on: "button", click: true },
      { on: "input", input: "AB7" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A pattern that is not a regular expression never passes",
    source: 'root = Form([Input("", "Code", "text", null, {pattern: "(ab"}), Button("Send")])',
    steps: [
      { on: "input", input: "(ab" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A step that only sets a value skips the rules",
    source:
      'root = Form([Input("", "Name", "text", null, {required: true}), Button("Add", @Set($n, $n + 1)), Text("n " + $n)])\n$n = 0',
    steps: [{ on: "button", click: true }],
  },
  {
    name: "A step that empties a field stops the send after it",
    source:
      'root = Form([Input($name, "Name", "text", null, {required: true}), Button("Clear and send", Action([@Set($name, ""), @ToAssistant("Hello " + $name)]))])\n$name = "Ada"',
    steps: [{ on: "button", click: true }],
  },
  {
    name: "A step that adds a field with a rule stops the send after it",
    source:
      'root = Form([Input($name, "Name"), $more ? Input("", "Why", "text", null, {required: true}) : null, Button("Send", Action([@Set($more, true), @ToAssistant("Hello " + $name)]))])\n$name = "Ada"\n$more = false',
    steps: [
      { on: "button", click: true },
      { on: "input", at: 1, input: "Because" },
      { on: "button", click: true },
    ],
  },
  {
    name: "A send after a step that changes a value sends it, and only once",
    source:
      'root = Form([Input($name, "Name", "text", null, {required: true}), Button("Send", Action([@Set($name, "Grace"), @ToAssistant("Hello " + $name)]))])\n$name = "Ada"',
    steps: [
      { on: "button", click: true, twice: true },
      { wait: 1500 },
      { on: "button", click: true },
    ],
  },
  {
    name: "Enter presses the one main button",
    source:
      'root = Form([Input("", "Name"), Button("Back", null, "outline"), Button("Send"), Button("Delete", null, null, "danger")])',
    steps: [
      { on: "input", input: "Ada" },
      { on: "input", key: "Enter" },
    ],
  },
  {
    name: "Enter does nothing with two main buttons, or a disabled one",
    source:
      'root = Col([Form([Input("", "Name"), Button("One"), Button("Two")]), Form([Input("", "City"), Button("Three", null, null, null, null, null, true)])])',
    steps: [
      { on: "input", key: "Enter" },
      { on: "input", at: 1, key: "Enter" },
    ],
  },
  {
    name: "Fields with one label get a number, and a label that has it keeps it",
    source:
      'root = Form([Input("a", "Name"), Input("b", "Name"), Input("c", "Name 2"), Input("d"), Input("e"), city, Button("Send")])\ncity = Input("f", "Name")',
    steps: [0, 1, 2, 3, 4, 5].map((at) => ({ on: "input", at, input: `edited ${at}` })),
  },
  {
    name: "Two forms with one name",
    source:
      'root = Col([Form("contact", [Input("a", "Name"), Button("One")]), Form("contact", [Input("b", "Name"), Button("Two")])])',
    steps: [
      { on: "input", input: "Ada" },
      { on: "input", at: 1, input: "Grace" },
      { on: "button", click: true },
      { on: "button", at: 1, click: true },
    ],
  },
  {
    name: "A field that leaves gives its name back",
    source:
      'root = Form([$first ? Input("a", "Name") : null, Input("b", "Name"), Button("Hide", @Set($first, false)), Button("Send", null, "outline")])\n$first = true',
    steps: [
      { on: "input", at: 1, input: "second" },
      { on: "button", click: true },
      { on: "input", input: "now the only one" },
    ],
  },
  {
    name: "A label that arrives in pieces",
    source: 'root = Form([Input("", "Na',
    streaming: true,
    steps: [
      { program: 'root = Form([Input("", "Name"), Input("", "Na', streaming: true },
      { program: 'root = Form([Input("", "Name"), Input("", "Name"), Butt', streaming: true },
      { program: 'root = Form([Input("", "Name"), Input("", "Name"), Button("Send")])' },
      { on: "input", input: "Ada" },
      { on: "input", at: 1, input: "Grace" },
      { on: "button", click: true },
    ],
  },
  {
    name: "An edit that renames a field, and one that renames the form",
    source: 'root = Form("a", [Input("", "Name"), Button("Send")])',
    steps: [
      { on: "input", input: "Ada" },
      { program: 'root = Form("a", [Input("", "City"), Button("Send")])' },
      { on: "button", click: true },
      { on: "input", input: "Oslo" },
      { program: 'root = Form("b", [Input("", "City"), Button("Send")])' },
      { on: "button", click: true },
      { on: "input", input: "Rome" },
      { wait: 1500 },
      { on: "button", click: true },
    ],
  },
  {
    name: "An edit that adds a rule",
    source: 'root = Form([Input("", "Name"), Button("Send")])',
    steps: [
      {
        program: 'root = Form([Input("", "Name", "text", null, {required: true}), Button("Send")])',
      },
      { on: "button", click: true },
      { program: 'root = Form([Input("", "Name"), Button("Send")])' },
      { on: "button", click: true },
    ],
  },
  {
    name: "Enter in a panel that opened inside a Form",
    source:
      'root = Form([Input("", "Name"), Popover("Add a note", [Input("", "Note")]), Button("Send")])',
    steps: [
      { on: "[aria-haspopup]", click: true },
      { on: "input", in: "panel", input: "Window seat" },
      { on: "input", in: "panel", key: "Enter" },
    ],
  },
  {
    name: "Enter in a Form inside a Form",
    source:
      'root = Form("outer", [Input("", "Name"), Form("inner", [Input("", "City"), Button("Find")]), Button("Send")])',
    steps: [
      { on: "input", at: 1, key: "Enter" },
      { on: "input", key: "Enter" },
    ],
  },
  {
    name: "Enter that picks a word, in a text area, or on a button",
    source:
      'root = Form([Input("", "Name"), TextArea("", "Notes"), Slider(1, 0, 3), Button("Send")])',
    steps: [
      { on: "input", key: "Enter", composing: true },
      { on: "textarea", key: "Enter" },
      { on: "[type=range]", key: "Enter" },
      { on: "button", key: "Enter" },
      { on: "input", key: "a" },
      { on: "input", key: "Enter" },
    ],
  },
  {
    name: "Text that is not a number stops the send",
    source:
      'root = Form([Input($n, "Guests", "number"), TextArea("", "Notes"), Button("Send")])\n$n = 2',
    steps: [
      { on: "input", input: "two" },
      { on: "button", click: true },
      { on: "input", input: "" },
      { on: "button", click: true },
      { on: "input", input: "1,200" },
      { on: "textarea", input: "Near the door" },
      { on: "button", click: true },
    ],
  },
  {
    name: "Rules on numbers",
    source:
      'root = Form([Input($n, "Code", "number", null, {minLength: 5, pattern: "^0"}), Button("Send")])\n$n = 2134',
    steps: [
      { on: "button", click: true },
      { on: "input", input: "02134" },
      { on: "button", click: true },
    ],
  },
];
