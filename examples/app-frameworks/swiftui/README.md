# OpenUI × SwiftUI Example

A native SwiftUI chat app that draws each model reply with the Intelligent UI library for Swift
([`packages/libraries/intelligent-ui-swift`](../../../packages/libraries/intelligent-ui-swift)) on
the OpenUI Swift runtime ([`packages/swift-lang`](../../../packages/swift-lang)). The model streams
[OpenUI Lang](https://www.openui.com/docs/openui-lang/overview); the app draws it as native views
while it arrives.

```
┌──────────────────────────┐        ┌──────────────────────────────┐
│  SwiftUI app (macOS/iOS) │  POST  │  Python backend (port 8787)  │
│                          │ ─────► │                              │
│  • OpenUIView            │        │  • POST /chat                │
│  • IntelligentUI.library │  SSE   │  • any OpenAI-compatible     │
│  • saves messages+state  │ ◄───── │    chat completions endpoint │
└──────────────────────────┘        └──────────────────────────────┘
```

## Project structure

```
swiftui/
├── app/
│   ├── Package.swift
│   └── Sources/
│       ├── ChatSample/ChatSample.swift   # the whole app: model, streaming, views
│       └── ExportSpec/main.swift         # prints the library's spec for the prompt
└── backend/
    ├── make_prompt.mjs                   # spec -> prompt/system-prompt.txt (lang-core)
    ├── package.json
    └── server.py                         # standard-library Python, streams the reply as SSE
```

## Getting started

You need Swift 6.2 or later (Xcode 26), Python 3, Node.js, and a key
for an OpenAI-compatible chat completions endpoint.

### 1. Export the spec and build the prompt

The model must be told which components the app can draw. The app's library exports that as a
spec, and lang-core turns the spec into the system prompt:

```bash
cd app
swift run ExportSpec > ../backend/openui-spec.json
cd ../backend
npm install
npm run prompt        # writes prompt/system-prompt.txt
```

Run both again whenever the library changes. Use this spec, not the JavaScript package's: the
Swift library leaves out the two web-view components (YouTube and HtmlView), and
`make_prompt.mjs` drops the one rule that names HtmlView.

### 2. Run the backend

```bash
cd backend
LLM_URL=https://api.example.com/v1/chat/completions LLM_API_KEY=... LLM_MODEL=... python3 server.py
```

| Variable      | Default                                      | What                                            |
| ------------- | -------------------------------------------- | ----------------------------------------------- |
| `LLM_URL`     | `https://api.openai.com/v1/chat/completions` | An OpenAI-compatible chat completions URL       |
| `LLM_API_KEY` | none                                         | Sent as `Authorization: Bearer ...` when set    |
| `LLM_MODEL`   | `gpt-5.5`                                    | The model                                       |
| `PORT`        | `8787`                                       | The port it listens on (127.0.0.1)              |
| `PROMPT`      | `prompt/system-prompt.txt`                   | The system prompt file, relative to `backend/`  |

It prints its URL once it starts:

```
POST /chat  {"messages": [{"role": "user" | "assistant", "content": "..."}]}
  -> text/event-stream:  data: {"delta": "..."}  ...  data: {"done": true}   (or data: {"error": "..."})
```

### 3. Run the app

```bash
cd app
swift run ChatSample
```

or open `app/Package.swift` in Xcode and run the `ChatSample` scheme. Ask for something with
structure ("compare three laptops in a table", "a form to book a table for four").

## How it works

`ChatSample.swift` is the whole app:

- `ChatModel` posts the conversation to the backend and appends each streamed `delta` to the reply.
- `OpenUIView(message.text, isStreaming:state:)` with `.openUILibrary(IntelligentUI.library)` draws
  the reply, redrawing as the text grows.
- `.onOpenUIAction` receives what the user does in a reply: a button's message (with the submitted
  form's values) is sent as the next user turn, and a tapped link is opened with SwiftUI's `openURL`.
- Each message is saved with its `OpenUIState` (form values and `$variables`), so a reply comes
  back as the user left it.

This package depends on the two packages in this repository by path. In your own app, install them
by URL instead: see [the library's README](../../../packages/libraries/intelligent-ui-swift/README.md#install).
