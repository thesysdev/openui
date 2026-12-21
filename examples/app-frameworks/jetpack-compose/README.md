# OpenUI Jetpack Compose Example

A full-stack example that renders OpenUI Lang with native Compose UI on Android, using [OpenUI for Jetpack Compose](../../../packages/kotlin-lang) (`com.openui:openui-compose`), the [Intelligent UI library for Compose](../../../packages/libraries/intelligent-ui-kotlin) (`com.openui:openui-intelligent-ui`) and a Next.js API backend. The model streams its reply in [OpenUI Lang](https://www.openui.com/docs/openui-lang/overview), and the app draws it with Intelligent UI's components as it arrives: cards, text, a chart, and a form whose submit sends the next turn. One component is the app's own, `OrderRow`. A `Query` runs `get_orders`, a tool the backend describes and the app answers, and `@OpenUrl` opens an order's tracking page in the browser.

## Architecture

```
┌─────────────────────────────────┐        ┌──────────────────────────────┐
│ Compose app (android-app/)      │  HTTP  │   Next.js backend (API)      │
│                                 │ ──────►│                              │
│  • Material 3 chat UI           │        │  • /api/chat  (POST)         │
│  • OpenUIView draws the streamed│◄────── │  • Prompt from the app's     │
│    OpenUI Lang (Intelligent UI) │  SSE   │    openui-spec.json          │
│  • get_orders tool, links       │        │  • Streams via OpenUI Cloud  │
└─────────────────────────────────┘        └──────────────────────────────┘
```

## Project Structure

```
jetpack-compose/
├── backend/                          # Next.js API server
│   ├── openui-spec.json              # The app's library and prompt options, exported by ./gradlew :app:openuiExportSpec
│   ├── src/
│   │   ├── library.ts                # Builds the system prompt from openui-spec.json
│   │   ├── tools.ts                  # The get_orders tool, described for the prompt
│   │   └── app/api/chat/route.ts     # Streaming chat endpoint (SSE)
│   └── env.example
└── android-app/                      # Gradle project (minSdk 26, compileSdk 37)
    ├── settings.gradle.kts
    ├── build.gradle.kts              # Plugin versions: AGP, Compose compiler, KSP, com.openui
    └── app/
        ├── build.gradle.kts          # Dependencies and the openui { } block
        └── src/
            ├── main/kotlin/com/openui/example/orders/
            │   ├── AppLibrary.kt     # Intelligent UI extended with the app's own library
            │   ├── PromptOptions.kt  # Intelligent UI's prompt rules and examples plus the app's
            │   ├── OrderRow.kt       # The app's component
            │   ├── Orders.kt         # The mock orders and the get_orders handler
            │   ├── ChatScreen.kt     # Chat UI, OpenUIView, actions
            │   ├── Composer.kt       # The input, in Intelligent UI's field look
            │   ├── ChatViewModel.kt  # The conversation and each answer's state
            │   ├── ChatBackend.kt    # The backend URL and the SSE client
            │   ├── OrdersTheme.kt    # One palette for Material 3 and Intelligent UI; the light/dark switch
            │   └── MainActivity.kt   # Light or dark mode
            └── main/res/xml/network_security_config.xml
```

## Getting Started

### Prerequisites

- Android Studio, or the command line with JDK 21 and the Android SDK (platform 37), with an emulator on API 26 or later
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

Open `android-app/` in Android Studio, pick an emulator, and run the `app` configuration. Or, with an emulator running:

```bash
cd android-app
./gradlew :app:installDebug   # needs ANDROID_HOME, or sdk.dir in android-app/local.properties
```

then open **Orders** on the emulator.

The app reaches the backend at `BACKEND_URL` in `ChatBackend.kt`, `http://10.0.2.2:3000/api/chat`. `10.0.2.2` is your computer as the Android emulator sees it, and `res/xml/network_security_config.xml` allows plain HTTP to that address only. On Android 17 the app asks for the local network permission at launch (`ACCESS_LOCAL_NETWORK`, requested in `MainActivity.kt`): allow it, or the chat never gets an answer. On a device, set `BACKEND_URL` to your computer's LAN address (`http://192.168.x.x:3000/api/chat`) and add that address to `network_security_config.xml`, or serve the backend over HTTPS.

## What's in This Example

### The app (`android-app/`)

The app depends on the published artifacts from Maven Central, so its Gradle setup can be copied into your own app as is:

```kotlin
// build.gradle.kts (the project's)
plugins {
    id("com.android.application") version "9.5.3" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.4.21" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false
    id("com.openui") version "1.3.1" apply false   // adds openui-compose, openui-ksp and openuiExportSpec
}

// app/build.gradle.kts
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.openui")
}
openui {
    library = "AppLibrary"
    promptOptions = "AppPromptOptions"
    specFile = rootProject.layout.projectDirectory.file("../backend/openui-spec.json")
}
dependencies {
    implementation("com.openui:openui-intelligent-ui:1.3.1")
}
```

These are the Android Gradle plugin, Kotlin and KSP versions kotlin-lang is built and tested with. Build once before you open the Kotlin files: openui-ksp generates `AppOpenUI` and `GetOrdersTool`, and Android Studio shows them in red until then.

**The library.** `AppLibrary.kt` is Intelligent UI as published, extended with the app's own: `OpenUILibrary.IntelligentUI.extend(AppOpenUI)`. Intelligent UI brings the root, the layout, text, chart and form components and its functions; `AppOpenUI` is generated by openui-ksp from the app's `@OpenUIComponent` declaration. The spec export loads this file on the JVM, so it keeps Android classes out of its top-level declarations.

**`OrderRow`** (`OrderRow.kt`) is the one component the app adds: a Material 3 `ListItem` with the item, the order ID, the total, and the status as an `AssistChip`. Tapping it runs its `action`, such as `@OpenUrl(o.trackingUrl)`. Its KDoc summary and `@param` lines are what the model reads:

| Prop      | Type                | Description                         |
| --------- | ------------------- | ----------------------------------- |
| `item`    | `String`            | What was ordered                    |
| `orderId` | `String`            | The order ID                        |
| `status`  | `OrderStatus`       | `pending`, `shipped` or `delivered` |
| `total`   | `Double`            | The total in USD                    |
| `action`  | `OpenUIActionPlan?` | What a tap does                     |

**The tool.** `get_orders` is defined on the backend, as in a web app: `backend/src/tools.ts` describes it for the prompt (its name, an optional `status` filter and the fields of an order), so the exported library has no tools. `Orders.kt` answers it by name in `AppTools` with five mock orders, the SwiftUI example's, after a short delay. A real app calls its own API there. Keep the two in step: the name, the argument and the fields.

**The chat.** `ChatScreen.kt` is a Material 3 `Scaffold`: a top bar, the messages, two suggestion chips on an empty chat, and an input whose Send button is off while a reply streams. The input (`Composer.kt`) is a `BasicTextField` drawn in Intelligent UI's field look from its public theme: a faint fill and border, and on focus a slightly darker border with a soft ring rather than a solid outline. Each assistant message is one `OpenUIView` with `library = AppLibrary` and `tools = AppTools`, and keeps its own renderer state in `ChatViewModel`, so a filled-in form survives rotation. `onAction` handles what the user does:

- `ContinueConversation` (a `@ToAssistant` press or a submitted form) sends the message as the next user turn, with the action's context and the form state appended. The bubble shows the short label.
- `OpenUrl` (`@OpenUrl`) hands the link to the system's browser through Compose's `LocalUriHandler`; OpenUI opens no link itself.
- `Custom` actions are logged.

A backend or network failure is shown in the chat; renderer errors are logged.

**The theme.** `OrdersTheme.kt` builds Material 3's colour scheme from Intelligent UI's own colours (`IntelligentTheme.of(darkTheme)`), so the app and the answers share one palette. Both start in the system's light or dark setting; the sun/moon button in the top bar switches between them (Intelligent UI's own `sun` and `moon` icons), and the status and navigation bar icons follow. Dynamic (wallpaper) colour is off.

### The spec (`backend/openui-spec.json`)

The backend never sees Kotlin code: it builds the prompt from the spec file, which the `com.openui` plugin's `openuiExportSpec` task writes. The file holds the library (`AppLibrary`) and, under `promptOptions`, the prompt options the build names (`AppPromptOptions`). Run it after you change a component, a tool or the prompt options, and commit the result:

```bash
cd android-app
./gradlew :app:openuiExportSpec
```

### The backend (`backend/`)

`PromptOptions.kt` holds what the prompt adds to the components: `IntelligentUIPromptOptions`, Intelligent UI's own examples and rules, as the library ships them, changed with `.with { }` to add three `toolExamples` written with this app's components (an orders card with one `OrderRow` per order and a chart, the return form, and its confirmation, which reads the order from `get_orders`) and `additionalRules` to show orders only from `get_orders`, to open each order's tracking page, and what the return form asks for.

`src/library.ts` splits the file, `const { promptOptions, ...library } = spec`, and passes both to `generateSystemPrompt` from `@openuidev/lang-core`, with the backend's own tools (`src/tools.ts`) and one rule of its own: today's date.

`src/app/api/chat/route.ts` sends the prompt and the conversation to OpenUI Cloud through the OpenAI SDK (`https://api.thesys.dev/v1/embed`) and streams the reply as SSE frames, `data: {"delta": "..."}`, then `data: {"done": true}`, or `data: {"error": "..."}`. To use another OpenAI-compatible endpoint, set `LLM_BASE_URL`, `LLM_API_KEY`, and `LLM_MODEL` in `.env.local` (see `env.example`).

### Using kotlin-lang from source

To build against the Kotlin packages in this repository instead of Maven Central (to try an unreleased change), include their builds in `android-app/settings.gradle.kts`:

```kotlin
pluginManagement {
    includeBuild("../../../../packages/kotlin-lang/openui-gradle-plugin")   // the com.openui plugin
    repositories {
        google()
        gradlePluginPortal()
        mavenCentral()
    }
}
// ... dependencyResolutionManagement, rootProject.name and include(":app") as before

includeBuild("../../../../packages/kotlin-lang")                       // openui-lang, openui-compose, openui-ksp
includeBuild("../../../../packages/libraries/intelligent-ui-kotlin")   // openui-intelligent-ui
```

Gradle then builds the plugin from source and substitutes the projects for `com.openui:openui-compose`, `com.openui:openui-ksp` and `com.openui:openui-intelligent-ui`; the `version "1.3.1"` lines can stay. The included builds need the Android SDK too (`ANDROID_HOME`, or `sdk.dir` in their own `local.properties`). Alternatively, `./gradlew publishToMavenLocal` in `packages/kotlin-lang` and then in `packages/libraries/intelligent-ui-kotlin`, and add `mavenLocal()` to both repository lists.

## Learn More

- [OpenUI Lang overview](https://www.openui.com/docs/openui-lang/overview)
- [OpenUI for Jetpack Compose](../../../packages/kotlin-lang) and its [docs](https://www.openui.com/docs/surfaces/jetpack-compose)
- [Intelligent UI for Jetpack Compose](../../../packages/libraries/intelligent-ui-kotlin)
- [System prompts](https://www.openui.com/docs/openui-lang/system-prompts)

## Verify

```bash
(cd backend && pnpm verify)
(cd android-app && ./gradlew :app:check :app:assembleDebug)
```
