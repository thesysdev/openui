# OpenUI SwiftUI Example

A full-stack example that renders OpenUI Lang with native SwiftUI on iPhone and Mac, using [OpenUI for SwiftUI](../../../packages/swift-lang) (`OpenUI`), the [Intelligent UI library for SwiftUI](../../../packages/libraries/intelligent-ui-swift) (`OpenUIIntelligentUI`) and a Next.js API backend. It is one multiplatform app target, not two apps: the same code runs as an iPhone app in the iOS Simulator and as a native Mac app. The model streams its reply in [OpenUI Lang](https://www.openui.com/docs/openui-lang/overview), and the app draws it with Intelligent UI's components as it arrives: cards, text, a chart, and a form whose submit sends the next turn. One component is the app's own, `OrderRow`, added with `IntelligentUI.library.extend`. A `Query` runs `get_orders`, a tool the backend describes and the app answers, and `@OpenUrl` opens an order's tracking page in Safari on iPhone and in the default browser on the Mac, through SwiftUI's `openURL`.

## Architecture

```
┌─────────────────────────────────┐        ┌──────────────────────────────┐
│ SwiftUI app (app/)              │  HTTP  │   Next.js backend (API)      │
│  iPhone and Mac, one target     │ ──────►│                              │
│  • SwiftUI chat UI              │        │  • /api/chat  (POST)         │
│  • OpenUIView draws the streamed│◄────── │  • Prompt from the app's     │
│    OpenUI Lang (Intelligent UI) │  SSE   │    openui-spec.json          │
│  • get_orders tool, links       │        │  • Streams via OpenUI Cloud  │
└─────────────────────────────────┘        └──────────────────────────────┘
```

## Project Structure

```
swiftui/
├── backend/                          # Next.js API server
│   ├── openui-spec.json              # The app's library and prompt options, written by the OrdersChatSpecTests test
│   ├── src/
│   │   ├── library.ts                # Builds the system prompt from openui-spec.json
│   │   ├── tools.ts                  # The get_orders tool, described for the prompt
│   │   └── app/api/chat/route.ts     # Streaming chat endpoint (SSE)
│   └── env.example
└── app/                              # Xcode project (iOS 17, macOS 14)
    ├── OrdersChat.xcodeproj          # Depends on https://github.com/thesysdev/openui from 1.3.1
    ├── Info.plist                    # iOS: plain HTTP to local hosts
    ├── OrdersChat/                   # The app target, for iPhone and Mac
    │   ├── AppLibrary.swift          # Intelligent UI extended with OrderRow
    │   ├── OrderRow.swift            # The app's component
    │   ├── Orders.swift              # The mock orders and the get_orders handler
    │   ├── ChatView.swift            # Chat UI, the input, OpenUIView, actions
    │   ├── ChatModel.swift           # The conversation and each answer's state
    │   ├── ChatBackend.swift         # The backend URL and the SSE client
    │   ├── Appearance.swift          # The light/dark switch, applied at the window's root
    │   └── OrdersChatApp.swift       # The app and its window
    └── OrdersChatSpecTests/
        └── SpecDriftTests.swift      # Writes backend/openui-spec.json; fails when it is out of date
```

## Getting Started

### Prerequisites

- Xcode 27 (Swift 6.4) or later, with an iOS Simulator runtime to run the iPhone app
- Node.js 24 and pnpm 10
- An OpenUI Cloud API key (https://console.thesys.dev/keys)

### 1. Start the backend

```bash
cd backend
pnpm install --ignore-workspace
cp env.example .env.local   # then set THESYS_API_KEY=sk-th-...
pnpm dev
```

The API is available at `http://localhost:3000/api/chat`. `package.json` pins pnpm 10 with `packageManager`, so a newer pnpm runs pnpm 10.23.0 for this folder.

### 2. Run the app

**In Xcode.** Open `app/OrdersChat.xcodeproj`. Xcode resolves the `openui` package (and swift-syntax, which builds its macros). On the first build Xcode asks you to trust the `OpenUIMacros` macro: click **Trust & Enable**. Then pick a run destination for the `OrdersChat` scheme:

- an iPhone simulator, such as iPhone 16 Pro, for the iPhone app;
- **My Mac** for the Mac app. It is signed to run locally, so it needs no team.

**From the command line.** `xcodebuild` cannot ask you to trust the macro, so pass `-skipMacroValidation`:

```bash
cd app

# iPhone, in the iOS Simulator (any installed iPhone simulator works; iPhone 16 Pro is an example)
xcodebuild -project OrdersChat.xcodeproj -scheme OrdersChat -skipMacroValidation \
  -destination 'platform=iOS Simulator,name=iPhone 16 Pro' -derivedDataPath build build
xcrun simctl boot "iPhone 16 Pro"; open -a Simulator
xcrun simctl install booted build/Build/Products/Debug-iphonesimulator/OrdersChat.app
xcrun simctl launch booted dev.openui.examples.OrdersChat

# Mac
xcodebuild -project OrdersChat.xcodeproj -scheme OrdersChat -skipMacroValidation \
  -destination 'platform=macOS' -derivedDataPath build build
open build/Build/Products/Debug/OrdersChat.app
```

(`simctl boot` reports an error if the simulator is already booted; that is fine.)

The app reaches the backend at `http://localhost:3000/api/chat` (`backendURL` in `ChatBackend.swift`); the iOS Simulator shares the Mac's network, so `localhost` is your Mac there too. To use another address, set the `BACKEND_URL` environment variable:

- in Xcode: **Product > Scheme > Edit Scheme > Run > Arguments > Environment Variables**, add `BACKEND_URL` = `http://localhost:3001/api/chat` (the scheme is shared, so keep this change out of your commits);
- in the iOS Simulator from the command line: `SIMCTL_CHILD_BACKEND_URL=http://localhost:3001/api/chat xcrun simctl launch booted dev.openui.examples.OrdersChat`;
- on the Mac from the command line: `BACKEND_URL=http://localhost:3001/api/chat build/Build/Products/Debug/OrdersChat.app/Contents/MacOS/OrdersChat`.

**Local networking.** The backend serves plain HTTP. On iOS, `Info.plist` sets App Transport Security's `NSAllowsLocalNetworking`, which allows plain HTTP to local hosts only. On macOS the app runs in the App Sandbox with the outgoing network connections entitlement (`ENABLE_OUTGOING_NETWORK_CONNECTIONS`, shown under **Signing & Capabilities > App Sandbox > Outgoing Connections (Client)**). For anything that is not a local host, serve the backend over HTTPS.

## What's in This Example

### The app (`app/`)

`OrdersChat.xcodeproj` has one app target, `OrdersChat`, whose supported destinations are iPhone and Mac (iOS 17, macOS 14; no Mac Catalyst). It depends on the published package by URL, `https://github.com/thesysdev/openui` from `1.3.1` (Up to Next Major), and links its `OpenUI` and `OpenUIIntelligentUI` products. To do the same in your app, use **File > Add Package Dependencies** with that URL, or in a `Package.swift`:

```swift
dependencies: [.package(url: "https://github.com/thesysdev/openui", from: "1.3.1")],
// in the target's dependencies:
.product(name: "OpenUI", package: "openui"),
.product(name: "OpenUIIntelligentUI", package: "openui"),
```

The package needs Xcode 27 (Swift 6.4): `@OpenUIComponent` puts a body macro on your view's `var body`, which Swift accepts from 6.4. The macros are a compiler plugin; nothing of it ships in the app. The only differences between iPhone and Mac are `#if os(...)` blocks: the inline title on iPhone and the Mac window's default size.

**The library.** `AppLibrary.swift` is Intelligent UI as published, extended with the app's own component:

```swift
static let library: OpenUILibrary = IntelligentUI.library.extend(
    components: [OrderRow.self],
    componentGroups: [OpenUIGroup("Orders", [OrderRow.self], notes: [...])])
```

Intelligent UI brings the root, the layout, text, chart and form components and its functions, and none of them is rebuilt. The spec test compiles `AppLibrary.swift`, `Orders.swift` and `OrderRow.swift` on their own, so those three files stay free of the rest of the app.

**`OrderRow`** (`OrderRow.swift`) is the one component the app adds, because Intelligent UI has no order row (its `ListItem` has no status or amount and no tap). It is declared with `@OpenUIComponent` and built from standard SwiftUI views in Intelligent UI's public theme colours: the item, the order ID, the total, and the status as a capsule chip in the tone Intelligent UI's `Badge` gives it. Tapping it runs its `action`, such as `@OpenUrl(o.trackingUrl)`. Its `///` summary and property comments are what the model reads:

| Prop      | Type                | Description                         |
| --------- | ------------------- | ----------------------------------- |
| `item`    | `String`            | What was ordered                    |
| `orderId` | `String`            | The order ID                        |
| `status`  | `OrderStatus`       | `pending`, `shipped` or `delivered` |
| `total`   | `Double`            | The total in USD                    |
| `action`  | `OpenUIActionPlan?` | What a tap does                     |

**The tool.** `get_orders` is defined on the backend, as in a web app: `backend/src/tools.ts` describes it for the prompt (its name, an optional `status` filter and the fields of an order), so the exported library has no tools. `Orders.swift` answers it by name in `appTools`, which `ChatView.swift` attaches with `.openUITools(appTools)`: five mock orders, the Jetpack Compose example's, after a short delay. A real app calls its own API there. Keep the two in step: the name, the argument and the fields.

**The chat.** `ChatView.swift` is a `NavigationStack` with the title, a toolbar, the messages in a `ScrollView` and `LazyVStack` that follows the reply as it grows, two suggestion buttons on an empty chat, and an input whose Send button is off while a reply streams. The input is a vertical `TextField` with the plain style, drawn in Intelligent UI's field look from its public theme: a faint ink fill and border, and on focus a slightly darker border with a soft ring rather than a solid outline. `ChatModel` is an `@Observable` that keeps the conversation in memory, one turn at a time; each assistant message is one `OpenUIView` with the app's library and keeps its own `OpenUIState`, and a spinner shows until its first text. The network is behind one protocol, `ChatBackend` (the history in, a stream of text out), so your own backend can replace `SSEChatBackend`. `onOpenUIAction` handles what the user does:

- `continueConversation` (a `@ToAssistant` press or a submitted form) sends the message as the next user turn, with `Context:` and `Form state:` lines appended. The bubble shows the action's short label (`humanFriendlyMessage`).
- `openURL` (`@OpenUrl`) goes to SwiftUI's `openURL` (`@Environment(\.openURL)`), which hands the link to the system: links open in Safari on iPhone and the default browser on the Mac. OpenUI opens no link itself.
- `custom` actions are logged.

A backend or network failure is shown in the chat; renderer errors are logged.

**The theme.** The app's chrome reads Intelligent UI's palette from `@Environment(\.intelligentTheme)` (the canvas, the ink as the tint, its borders and surfaces), so the app and the answers share one palette. Both start in the system's light or dark setting; the toolbar button switches between them, and the pick is kept in the window's scene storage. `Appearance.swift` applies `.intelligentUIMode(...)` at the window's root, so the chrome and the answers follow it together. The button uses the SF Symbols `sun.max` and `moon`, because Intelligent UI's own icon view isn't public. The system accent colour is not used.

### The spec (`backend/openui-spec.json`)

The backend never sees Swift code: it builds the prompt from the spec file, and Swift has no export command, so the `OrdersChatSpecTests` test target is how the file is written and refreshed. It calls `OpenUI.checkSpec(AppLibrary.library, promptOptions: AppLibrary.promptOptions, at: <backend>/openui-spec.json)`, which writes the file when it is missing and fails with the update command when it is stale. The file holds the library and, under `promptOptions`, its prompt options. After you change a component or the prompt options, write it again and commit the result:

```bash
cd app
TEST_RUNNER_OPENUI_UPDATE_SPEC=1 xcodebuild test -project OrdersChat.xcodeproj -scheme OrdersChat \
  -destination 'platform=macOS' -skipMacroValidation -only-testing:OrdersChatSpecTests
```

(`xcodebuild` passes `TEST_RUNNER_`-prefixed variables to the test as `OPENUI_UPDATE_SPEC`.) `OrdersChatSpecTests` is a plain macOS test bundle with no host app: a test hosted in the sandboxed app could not write the repository's file, and the app's own sandbox stays as it is. It compiles the library's three files from `OrdersChat/` and links the two products itself.

### The backend (`backend/`)

`AppLibrary.promptOptions` (in `AppLibrary.swift`) holds what the prompt adds to the components: `IntelligentUI.promptOptions`, Intelligent UI's own examples and rules, as the library ships them, plus three `toolExamples` written with this app's components (an orders card with one `OrderRow` per order and a chart, the return form, and its confirmation, which reads the order from `get_orders`) and `additionalRules` to show orders only from `get_orders`, to open each order's tracking page, and what the return form asks for.

`src/library.ts` splits the file, `const { promptOptions, ...library } = spec`, and passes both to `generateSystemPrompt` from `@openuidev/lang-core`, with the backend's own tools (`src/tools.ts`) and one rule of its own: today's date.

`src/app/api/chat/route.ts` sends the prompt and the conversation to OpenUI Cloud through the OpenAI SDK (`https://api.thesys.dev/v1/embed`) and streams the reply as SSE frames, `data: {"delta": "..."}`, then `data: {"done": true}`, or `data: {"error": "..."}`. To use another OpenAI-compatible endpoint, set `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` in `.env.local` (see `env.example`).

### Using the repository's Swift sources

To build against the Swift packages in this repository instead of the published 1.3.1 (to try an unreleased change), replace the URL reference with a local one to the repository's root, whose `Package.swift` declares the same `OpenUI` and `OpenUIIntelligentUI` products:

- **In Xcode:** select the project, open **Package Dependencies**, remove `openui`, then click **+ > Add Local...** and choose the repository's root folder. Add `OpenUI` and `OpenUIIntelligentUI` to the `OrdersChat` and `OrdersChatSpecTests` targets.
- **In the project file:** in `OrdersChat.xcodeproj/project.pbxproj`, replace the `XCRemoteSwiftPackageReference "openui"` section with a local reference that keeps its ID, so the four product dependencies still point at it:

  ```
  /* Begin XCLocalSwiftPackageReference section */
  		0A1C00000000000000000040 /* XCLocalSwiftPackageReference "../../../.." */ = {
  			isa = XCLocalSwiftPackageReference;
  			relativePath = ../../../..;
  		};
  /* End XCLocalSwiftPackageReference section */
  ```

Xcode then builds `packages/swift-lang` and `packages/libraries/intelligent-ui-swift` from source and drops the `openui` pin from `Package.resolved`. Keep this change out of your commits.

## Learn More

- [OpenUI Lang overview](https://www.openui.com/docs/openui-lang/overview)
- [OpenUI for SwiftUI](../../../packages/swift-lang) and its [docs](https://www.openui.com/docs/surfaces/swiftui)
- [Intelligent UI for SwiftUI](../../../packages/libraries/intelligent-ui-swift)
- [System prompts](https://www.openui.com/docs/openui-lang/system-prompts)

## Verify

```bash
(cd backend && pnpm verify)
(cd app && xcodebuild build -project OrdersChat.xcodeproj -scheme OrdersChat \
  -destination 'platform=iOS Simulator,name=iPhone 16 Pro' -skipMacroValidation)
(cd app && xcodebuild build -project OrdersChat.xcodeproj -scheme OrdersChat \
  -destination 'platform=macOS' -skipMacroValidation)
# The spec test: passes while backend/openui-spec.json matches the library
(cd app && xcodebuild test -project OrdersChat.xcodeproj -scheme OrdersChat \
  -destination 'platform=macOS' -skipMacroValidation -only-testing:OrdersChatSpecTests)
```
