# @openuidev/intelligent-ui-vue

OpenUI's Intelligent UI library for Vue 3: the components a model arranges into an answer, and the
`@functions` the answer computes with. It has the same names, props and defaults as the React
library, `@openuidev/intelligent-ui-library`, so a model needs the same prompt for both.

**In progress.** It has 20 of the 52 components: Col, Text, Link, Markdown, Code, Math, Button,
Slider, Icon, Table, Svg, Circle, Ellipse, Rect, Line, Path, Polyline, Polygon, SvgText and G. All
59 functions are there.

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

Without a `ThemeProvider` an answer brings the default light theme.

`generateSystemPrompt({ library: library.toSpec(), promptOptions })` from `@openuidev/vue-lang`
makes the system prompt. Until all 52 components are here, some examples in `promptOptions` use ones
that are missing.

The package is ES modules only, like `@openuidev/vue-lang`. As with React, HTML from a server has no
component styles until the page loads in the browser. Two apps rendered on a server into one page
each need their own `app.config.idPrefix`.

## How it is put together

| Folder                      | What is in it                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `src/common`                | No Vue: schemas, functions, styles, themes and text parsing, mostly copied from the React library |
| `src/components`, `src/lib` | The Vue components, laid out like the React library                                               |
| `src/vue`                   | Helpers for what Vue does differently from React                                                  |
| `reference`                 | What the React library does, recorded for the tests                                               |

```bash
pnpm run test          # compares with the recording; needs no React
pnpm run record        # records the React library again (build the packages first)
pnpm run check:copied  # lists what changed in the React library since the code was copied
```
