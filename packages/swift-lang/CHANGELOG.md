# Changelog

- Removed: `OpenUITheme` (colours, fonts, spacing, radii), `.openUITheme`, `openUIColors`, the
  `theme`/`colors` members of the component context and the tint/theme accent wiring, together
  with the flex layout helpers (`OpenUIFlowLayout`, `OpenUIColumnLayout`, `OpenUIFlexBox`, ...),
  `OpenUIMarkdownText`, `openUIStretchesToWidth` and `OpenUIChildren(_:stretch:)`. They are
  react-ui's look, not react-lang's renderer: a component library owns them. The renderer's own
  text (a scalar child) uses SwiftUI defaults.

## Unreleased: @OpenUIName, and gaps from porting open-intelligent-ui (breaking)

- Changed: `@OpenUIName("x")` replaces `@OpenUIProp("x")` and `@OpenUIComponent("x")`. One
  attribute names what the model sees: a component, a named model, a prop or a call's param, and a
  type (an inline object, a union, a choice enum with `@OpenUIModel`), which then prints by name
  and sits once in `$defs` (lang-core `tagSchemaId`). **Migrate** `@OpenUIProp("body")` to
  `@OpenUIName("body")` and `@OpenUIComponent("Name")` to `@OpenUIName("Name") @OpenUIComponent`.
- Changed: `@OpenUIName("x")` also names an `@OpenUIAction`, `@OpenUIFunction` or `@OpenUITool`
  (`@OpenUIName("Range") @OpenUIFunction struct RangeOf` is `@Range(...)`), as Kotlin does.
  **Migrate** `@OpenUITool("find_flights")` to `@OpenUIName("find_flights") @OpenUITool`.
- Added: a union with a scalar or array case can be an `@OpenUIBinding` (`$binding<string | number>`).
- Added: a union case may be a children list (`[Node]`, `OpenUIChildren`): `string | Node[]`;
  `OpenUIEntry` is a prop value (`any`); a one-case enum is its case's type.
- Added: `@Environment(\.openUIStatementId)`, the element's statement id, to key state of a
  component with no name prop.
- Added: `OpenUIChild.component(T.self)`, the typed struct of a child of that type.
- Added: a tool's argument and result field comments are their `description` in the spec.
- Added: `OpenUIRender(value)`, react-lang `renderNode(value)` for any `OpenUIValue`: a component
  the model wrote draws as its own child node, scalars as text, arrays item by item, null and
  objects as nothing; data shaped like an element stays data.

## Unreleased: forms by environment, shared fixture (breaking)

- Changed: `OpenUIForm(name)`'s form is what its block draws (an environment value, react-lang
  FormNameContext): several forms in one component are separate; a field drawn outside the block
  is not in the form; when the form leaves the screen its validation messages go. A component a
  parent draws itself (a typed prop, a union case) keeps its own trigger and forms
  (`@OpenUIComponent` now draws `body` through `_OpenUIComponentBody`).
- Changed: `@OpenUIBinding var x: T = v` is a compile error naming the fix: a binding is optional
  only when its type is optional (`@OpenUIBinding var x: T? = v`), as on Android. **Migrate** by
  adding `?`.
- Changed: outside a message (a `#Preview`), `form.submit(label, action)` and
  `@Environment(\.openUITrigger)` run the action's preview handler (`OpenUIActionPlan { ... }`).
- Changed: `@OpenUIProp("…")` takes only a prop name (a letter or `_`, then letters, digits or `_`).
- Changed: what the macros expand to is underscored and hidden from the documentation
  (`_typedComponent`, `_typedModel`, `OpenUIProp._typed`, `context._read`, `_openUIBinding`);
  `OpenUIComponentContext`, `OpenUIProp`, `OpenUIComponentDefinition` and the expansion helpers are
  `@_documentation(visibility: internal)`.
- Changed: tool schemas in the spec carry no `additionalProperties` (MCP tool schemas, the shared
  fixture's react-lang spec).
- Added: `Tests/SharedFixtureTests`, the cross-platform fixture: spec and lang-core prompt equal
  react-lang's.
- README: the sections and example components of the Android README; copying a built-in comes with
  the next release.

## Unreleased: the four kinds (breaking)

| Kind | Prompt | Swift |
| --- | --- | --- |
| Component | `FlightCard(from: string, to: string)` | `@OpenUIComponent struct FlightCard: View` |
| Model (named data its parent reads) | `Series(name: string, values: number[])` | `@OpenUIModel struct Series` |
| Inline object | `{src: string, alt?: string}` | `@OpenUIModel(.inline) struct ImageRef` |
| Union | `string \| {src: string, alt?: string} \| FlightCard` | `@OpenUIModel enum Leading` |

- Changed: `@OpenUIModel struct` is now a named model: listed in the prompt like a component,
  registered in `components:`, written by name, read by its parent through a prop of its type; it
  may hold `OpenUIChildren` and component types. **Migrate** every `@OpenUIModel struct` that was
  an object written inline (tool and action data, object props) to `@OpenUIModel(.inline) struct`;
  `@OpenUIModel enum` is unchanged.
- Added: `@OpenUIProp("body") var bodyText: String?`, a prop's prompt name, only for names Swift
  can't use (a View's `body`). The name must be a non-empty string literal, unique among the props.
- Added: `OpenUIForm(name) { form in ... }` makes the component that draws it a form (react-ui
  Form's providers): its children and its own fields store under the form and register with its
  validation; `form.submit(label, action)` validates, then runs the action or sends the label.
- Added: the root must be a component; a model as root stops the app.
- Changed: the builder API (`OpenUIComponentDefinition`'s view-closure initializers, `.part`,
  `OpenUIComponentRole`, `OpenUILibrary(components:root:...)`, `extend(definitions:)`,
  `OpenUIComponentInfo.role`) is `@_spi(OpenUIBuilder)`: OpenUI's component libraries import it,
  apps write `@OpenUIComponent` / `@OpenUIModel` (which expand to the new
  `OpenUIComponentDefinition._typedComponent` / `._typedModel`). A copied built-in is now a typed
  component with its own name (README "Copy and customise a component").
- Read a form field through `field` (`field.value`, `field.$value`), never through the
  `@OpenUIBinding` property (README "Forms").

## Unreleased: native DevX v1 (breaking)

The typed API now has one way per concept and gives the same prompt as the Android SDK.

- Added:
  - `@OpenUIBinding var x: T`: a two-way prop (`$binding<T>`), optional when the type is optional
    or the property has an initial value, required otherwise. `$x.binding` is a SwiftUI `Binding`.
  - `OpenUIFormField(name, value: $value, rules:) { field in ... }` with one `OpenUIField`
    (`value`, `$value`, `error`, `enabled`, `focusChanged(_:)`): the value follows lang-core
    `resolveStateField` (the `$variable`, else the form's entry, else, outside a form, the message
    state under the name); the field registers its rules with its form while shown. Validation
    sees the raw value (stored, else literal, else initial value, else none), never the Swift
    getter's empty value; an initial value is stored in the form once the message is done.
    Inside a form field, read and write the value only through `field`; the `@OpenUIBinding`
    property is the raw input (react's `props.value` next to `useStateField`).
  - `@OpenUITool` (name in snake_case or given, `returns:`), `.openUITool(T.self) { ... }` with a
    compiler-checked result, `OpenUILibrary(tools:)` / `extend(tools:)`, and `tools` in the spec as
    lang-core `ToolSpec`s. A declared tool with no handler is reported through `onError` in a call
    of its own (once, and again when the tools change), never in the message's error list.
  - `@Environment(\.openUITrigger)` (react-ui Button's `triggerAction`: sends the label when the
    model gave no action, validates the enclosing form first) and `@Environment(\.openUIIsStreaming)`.
  - `OpenUIGroup(name, components, notes:)` for `componentGroups`.
  - `OpenUI.exportSpec(library, to:)`.
- Changed:
  - `OpenUILibrary(root:components:componentGroups:functions:actions:tools:)` takes an explicit
    root; it and `extend(...)` (the same parameters) do not throw: a wrong definition stops the app
    with `preconditionFailure("OpenUILibrary: <reason>")`, so `static let library = ...` needs no
    `do`/`catch`. `try OpenUILibrary.validated(...)` and `try library.validatedExtend(...)` take
    the same parameters and throw `OpenUILibraryError` with the reason instead (tests, libraries
    assembled at run time). `extend` rejects a component name the library already has (it never
    replaces one; `extend(definitions:)` still does).
  - A union case holding another union is flattened in the prompt and the schema.
  - The macros put the members that name prop types in the type's body, so types nested in another
    type see their siblings.
  - A mutation is no longer cancelled when its message goes away (react-lang has no cancellation).
  - The builder's field handle `OpenUIFormField` is now `OpenUIFieldContext`.
  - A library action or function taking (or returning) a component or an action is a library
    error, as for tools.
  - `OpenUIPropValue` no longer defaults `init?(openUIValue:)` and `openUIValue`: a hand-written
    conformance says how values decode and encode.
  - `extend(...)` no longer caches libraries for the process: build the library once.
  - A wrapped property that needs a value and has none (`@ObservedObject var store: Store`) is a
    macro error naming the fix.
- Removed (compile errors that name the replacement where the macro sees them):
  - `@OpenUIField` and the auto-adding of typed fields to FormControl's `input`
    (`takesFormFields`). v1 gap: a custom field cannot be used in the standard Form or FormControl.
  - Plain closures as actions (`(() -> Void)?`), `OpenUIActionPlan.Of<...>` (action restriction),
    `@Binding` props, `@ViewBuilder` / generic view content (use `OpenUIChildren`).
  - The generated `body` of a `: View` union (draw the case with `switch`).
  - `componentGroups:` as a dictionary literal with `groupNotes:`, `OpenUILibrary(_:)`,
    `extend(_:...)`, `@Environment(\.performOpenUIAction)` (`OpenUIPerformAction`),
    `writeSpec(to:)`.

## 0.0.1

The first release of OpenUI for Swift, as two packages:

- `swift-lang`:
  - `OpenUILang`: the OpenUI Lang parser and headless runtime, a port of `@openuidev/lang-core` 1.2.
  - `OpenUI`: the SwiftUI runtime (`OpenUIView`, `OpenUISession`, the setup modifiers, tools,
    actions, forms, state persistence, theme, limits) with the `@OpenUIComponent`, `@OpenUIModel`,
    `@OpenUIField`, `@OpenUIAction` and `@OpenUIFunction` macros (0.0.1 names).
