# @openuidev/intelligent-ui-vue

OpenUI's Intelligent UI library for Vue 3: 52 components a model arranges into an answer, and 59
`@functions` the answer computes with. Names, props, defaults and prompt are those of the React
library ([`packages/libraries/intelligent-ui`](../intelligent-ui), `@openuidev/intelligent-ui-library`),
so one prompt serves both.

## Install

```bash
npm install @openuidev/intelligent-ui-vue @openuidev/vue-lang zod
```

It needs Vue 3.5.22 or later. The package is ES modules only, like `@openuidev/vue-lang`.

## Use

```vue
<script setup lang="ts">
import { library, ThemeProvider } from "@openuidev/intelligent-ui-vue";
import { Renderer } from "@openuidev/vue-lang";

defineProps<{ response: string; isStreaming: boolean }>();
const onAction = (event: { humanFriendlyMessage: string }) => console.log(event);
</script>

<template>
  <ThemeProvider mode="light">
    <Renderer
      :response="response"
      :library="library"
      :is-streaming="isStreaming"
      @action="onAction"
    />
  </ThemeProvider>
</template>
```

No stylesheet has to be imported. `ThemeProvider` is optional: without one an answer brings the
default light theme. It sets the `mode`, `"light"` or `"dark"`, and takes `lightTheme` and
`darkTheme` overrides. It paints no background, so use the mode that matches your page:
`mode="dark"` needs a dark page. A provider inside another one starts from the outer one's mode and
overrides.

The backend makes the system prompt from the same library:

```ts
import { library, promptOptions } from "@openuidev/intelligent-ui-vue";
import { generateSystemPrompt } from "@openuidev/vue-lang";

const systemPrompt = generateSystemPrompt({ library: library.toSpec(), promptOptions });
```

To try the library without a model, give the `Renderer` this as its `response`:

```
root = Col([Slider($tip, 0, 30, 5, "Tip"), Text("Tip: " + $tip + "%"), Chart("bar", [{day: "Mon", km: 12}, {day: "Tue", km: 9}])])
$tip = 15
```

## Nuxt and other servers

It renders on a server, and the browser takes the page over. As with React, HTML from a server has
no component styles and no state values until the page loads in the browser. Two apps rendered on a
server into one page each need their own `app.config.idPrefix`. When a program asks for today's date
and the visitor's differs from the server's, the browser corrects the text, but a color or another
style that depends on the date stays as the server sent it.

HTML does not allow a paragraph inside a drawing and moves it out. A server's page with a `Text`
inside a `G` is therefore drawn again in the browser, with a warning.

## Differences from the React library

The model sees no difference. On the page, five components are built on other parts than in React,
and look the same but for these points:

| Component                    | Built on                                                                                                 | What differs                                                                                                                                                                                                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Select, Checkbox, RadioGroup | `reka-ui`, which is Radix for Vue                                                                        | A Select in a Popover opens inside its panel. In React the panel closes instead. On a touch screen a Select keeps the focus when a tap elsewhere closes its menu                                                                                                                                                        |
| RadioGroup's cards           | This library's own Markdown, not a second one                                                            | Bold text in a description keeps the size and color of the text around it                                                                                                                                                                                                                                               |
| DatePicker                   | `reka-ui`'s calendar                                                                                     | The label names the field and its calendar. Tab stays in the open calendar until Escape or a pick. A screen reader hears "June 12", not "June 12th"                                                                                                                                                                     |
| Chart                        | `d3-scale` and `d3-shape`, with the parts this library needs of `react-components`' charts written again | The full text of a name that was cut short is the browser's own tooltip. The tooltip and the highlight move with CSS transitions instead of React's springs. A chart is at most 10,000px high; React has no limit and never finishes an endless one. With two rows of one name, a line's dot sits on the value it tells |

## How it is put together

| Folder                      | What is in it                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| `src/common`                | No components: schemas, functions, styles, themes and text parsing, mostly copied from the React library |
| `src/components`, `src/lib` | The Vue components, laid out like the React library                                                      |
| `src/vue`                   | Helpers for what Vue does differently from React                                                         |
| `reference`                 | What the React library does, recorded for the tests                                                      |

```bash
pnpm run test          # compares with the recording; needs no React
pnpm run record        # records the React library again (build the packages first)
pnpm run check:copied  # lists what changed in the React library since the code was copied
```

After a change in the React library: `check:copied` says which files to look at, `record` writes
down what the library does now, and the tests show what is left to do here.
