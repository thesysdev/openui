# @openuidev/intelligent-ui-library

An OpenUI component library for Intelligent UI answers: the components, `@functions`, prompt
options and examples a model uses to compose them.

## Install

```sh
pnpm add react react-dom @openuidev/intelligent-ui-library @openuidev/react-lang @openuidev/lang-core
```

`@openuidev/react-lang` and `@openuidev/lang-core` are peer dependencies, so your app and the library
share one copy. If your package manager does not install peers (yarn v1, `npm --legacy-peer-deps`),
also add `zod` and `zustand@4`.

Both OpenUI runtime peers must be at least 1.3.1 and below 2.0.0. When testing an
unreleased checkout, build the workspace together. For a strict install from tarballs,
apply the pending Changesets in a disposable checkout before packing. The unversioned
1.3.0 tarballs do not satisfy the runtime requirement.

## Usage

New to OpenUI? Start with [Getting Started](https://www.openui.com/docs/getting-started).

Export the library spec with the CLI from a file that re-exports the library:

```ts
// src/lib/intelligent-ui-library.ts
export { library } from "@openuidev/intelligent-ui-library";
```

```sh
npx @openuidev/cli generate src/lib/intelligent-ui-library.ts --spec --out src/generated/intelligent-ui.spec.json
```

On the server, build the system prompt from the spec and the library's `promptOptions`:

```ts
import { generateSystemPrompt } from "@openuidev/lang-core";
import { promptOptions } from "@openuidev/intelligent-ui-library";
import library from "./generated/intelligent-ui.spec.json";

const systemPrompt = generateSystemPrompt({ library, promptOptions });
```

Send it as the system message, then render the model's response:

```tsx
import { ThemeProvider, library } from "@openuidev/intelligent-ui-library";
import { Renderer } from "@openuidev/react-lang";

export function IntelligentMessage({ response }: { response: string }) {
  return (
    <ThemeProvider mode="light">
      <Renderer response={response} library={library} />
    </ThemeProvider>
  );
}
```

`ThemeProvider` is optional. It sets the mode and takes `lightTheme` and `darkTheme` overrides.
It paints no background, so use the mode that matches your page: `mode="dark"` needs a dark page.
Without a mode it follows a react-components `ThemeProvider` around your app, or light without
one. An OpenUI chat (`@openuidev/react-ui`) uses that same `ThemeProvider`, so answers in a dark
chat are dark without one.

`promptOptions` holds the generation rules and examples. To build your own options, spread its
`examples` and `additionalRules`, which are also exported on their own.

## Components

`Col` is the root. 52 components in 6 groups:

| Group          | Components                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layout         | `Col`, `Row`, `Box`, `Grid`, `Card`, `Carousel`, `Popover`, `Divider`, `Spacer`                                                                           |
| Text           | `Title`, `Text`, `Caption`, `Label`, `Badge`, `Link`, `List`, `ListItem`, `Markdown`, `Quote`, `Code`, `Math`                                             |
| Inputs         | `Button`, `IconButton`, `Pressable`, `Input`, `TextArea`, `Select`, `SegmentedControl`, `Slider`, `Checkbox`, `RadioGroup`, `DatePicker`, `Timer`, `Form` |
| Media and data | `Image`, `Icon`, `Table`, `Chart`, `YouTube`                                                                                                              |
| Play           | `Flashcard`, `Celebration`                                                                                                                                |
| Drawing        | `Svg`, `G`, `Circle`, `Ellipse`, `Rect`, `Line`, `Path`, `Polyline`, `Polygon`, `SvgText`, `HtmlView`                                                     |

59 `@functions` let an answer compute with its own state; the generated system prompt lists them.
